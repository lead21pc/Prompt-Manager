import test from 'node:test';
import assert from 'node:assert/strict';
import { DraftWriter } from '../src/sessions/draft-writer';

const draft = (content: string) => ({ content, expectedHash: 'saved-hash' });
function gate() {
  let release!: () => void;
  const promise = new Promise<void>(r => {
    release = r;
  });
  return { promise, release };
}

test('remake M1 writer: independent document buffers share one serialized write owner', async () => {
  const first = gate(),
    started = gate(),
    order: string[] = [];
  let active = 0,
    peak = 0;
  const writer = new DraftWriter(
    async (id, value) => {
      active++;
      peak = Math.max(peak, active);
      order.push(`${id}:${value?.content}`);
      if (id === 'a') {
        started.release();
        await first.promise;
      }
      active--;
    },
    () => assert.fail('unexpected storage failure'),
    60000,
  );
  writer.schedule('a', draft('older'));
  writer.schedule('a', draft('latest'));
  writer.schedule('b', draft('other document'));
  const flushed = writer.flush();
  await started.promise;
  assert.deepEqual(order, ['a:latest']);
  const saved = writer.run(async () => {
    assert.equal(active, 0);
    order.push('explicit-save');
  });
  first.release();
  assert.equal(await flushed, true);
  await saved;
  assert.equal(peak, 1);
  assert.deepEqual(order, ['a:latest', 'b:other document', 'explicit-save']);
});

test('remake M1 writer: an older failed write cannot replace a newer pending draft', async () => {
  const started = gate(),
    finish = gate(),
    written: string[] = [];
  let failures = 0;
  const writer = new DraftWriter(
    async (_id, value) => {
      written.push(value!.content);
      if (value!.content === 'old') {
        started.release();
        await finish.promise;
        throw new Error('fixture IO');
      }
    },
    () => {
      failures++;
    },
    60000,
  );
  writer.schedule('a', draft('old'));
  const old = writer.flush();
  await started.promise;
  writer.schedule('a', draft('new'));
  finish.release();
  assert.equal(await old, false);
  assert.equal(await writer.flush(), true);
  assert.deepEqual(written, ['old', 'new']);
  assert.equal(failures, 1);
});

test('remake M1 writer: deletion follows an in-flight put and prevents its failed retry from resurrecting a draft', async () => {
  const started = gate(),
    finish = gate(),
    written: string[] = [];
  const writer = new DraftWriter(
    async (_id, value) => {
      written.push(value ? 'put' : 'delete');
      if (value) {
        started.release();
        await finish.promise;
        throw new Error('fixture IO');
      }
    },
    () => {},
    60000,
  );
  writer.schedule('a', draft('discarded'));
  const put = writer.flush();
  await started.promise;
  const forgotten = writer.forget('a');
  finish.release();
  await put;
  await forgotten;
  assert.equal(await writer.flush(), true);
  assert.deepEqual(written, ['put', 'delete']);
});

test('remake M1 writer: a failed latest draft remains retryable and a later job still runs', async () => {
  let failing = true;
  const order: string[] = [];
  const writer = new DraftWriter(
    async (_id, value) => {
      order.push(value!.content);
      if (failing) throw new Error('fixture IO');
    },
    () => {},
    60000,
  );
  writer.schedule('a', draft('retained'));
  assert.equal(await writer.flush(), false);
  failing = false;
  assert.equal(await writer.flush(), true);
  await writer.run(async () => {
    order.push('next action');
  });
  assert.deepEqual(order, ['retained', 'retained', 'next action']);
});
