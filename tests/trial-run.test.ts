import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { BehaviorStore } from '../backend/behavior';
import { TrialStore } from '../backend/trial';
import { WorkspaceStore } from '../backend/workspace';
import { parseCriteria } from '../src/agent-tests';
import { fakeCli } from './fake-cli';
import type { TrialConfigInput } from '../src/trial-types';
import type { AIIntegrationState } from '../src/types';

/** An OpenAI-compatible stand-in: every request is kept, and each answer can be held back until released. */
async function provider(answer: (body: any) => { content: string; finish?: string } = () => ({ content: 'ok' })) {
  const seen: any[] = [],
    held: (() => void)[] = [];
  let hold = false;
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    seen.push(body);
    if (hold) await new Promise<void>(r => held.push(r));
    if (res.destroyed) return;
    const { content, finish = 'stop' } = answer(body);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ model: body.model, choices: [{ message: { content }, finish_reason: finish }] }));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/v1`;
  return {
    url,
    seen,
    hold: (on: boolean) => (hold = on),
    release: () => held.splice(0).forEach(r => r()),
    close: () =>
      new Promise<void>(r => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

function fixture(url = 'http://127.0.0.1:9/v1') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-trial-run-')),
    root = path.join(directory, 'files'),
    data = path.join(directory, 'data'),
    bin = path.join(directory, 'bin'),
    before = process.env.PATH;
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'Version A: always answer in French.');
  fs.writeFileSync(path.join(root, 'notes.txt'), 'sample note');
  process.env.PATH = `${bin}${path.delimiter}${before}`;
  let state: AIIntegrationState = {
    providers: { custom: { id: 'custom', name: 'Fixture', enabled: true, apiKey: 'fixture-key', baseUrl: url } as any },
  };
  let store = new WorkspaceStore(data);
  const w = store.register(root),
    doc = store.scan(w.id).documents.find(d => d.relativePath === 'AGENTS.md')!;
  const behavior = () => new BehaviorStore(store, () => state),
    trial = () => new TrialStore(store);
  /** Saves a configuration and a scenario, then prepares a manifest with A = the saved file and B = pasted text. */
  const manifest = (config: Partial<TrialConfigInput> = {}, expected = 'Must have: bonjour\nMust not have: hello') => {
    const c = trial().config(w.id, {
      expectedRevision: 0,
      value: {
        name: 'Run',
        kind: 'agents',
        route: 'api',
        provider: 'custom',
        model: 'fixture-model',
        effort: '',
        target: '',
        sampleWorkspaceId: '',
        ...config,
      },
    });
    const s = trial().scenario(w.id, {
      expectedRevision: 0,
      value: { name: 'Greeting', task: 'Greet the user.', expected },
    });
    const left = { kind: 'current' as const, documentId: doc.id },
      right = { kind: 'text' as const, text: 'Version B: always answer in English.' },
      diff = store.compare(left, right);
    return trial().prepare(w.id, {
      name: 'Trial',
      confirmed: true,
      configId: c.id,
      configRevision: c.revision,
      scenarioId: s.id,
      scenarioRevision: s.revision,
      left,
      right,
      leftHash: diff.left.contentHash,
      rightHash: diff.right.contentHash,
    });
  };
  return {
    root,
    bin,
    w,
    doc,
    manifest,
    behavior,
    setState: (next: AIIntegrationState) => (state = next),
    get store() {
      return store;
    },
    restart() {
      store.close();
      store = new WorkspaceStore(data);
    },
    done() {
      process.env.PATH = before;
      store.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

test('criteria of a trial scenario come from its Must have and Must not have lines; prose alone leaves it unscored', () => {
  assert.deepEqual(parseCriteria('Phải có: bonjour, /salut/\nCấm có: hello\nThe tone stays polite.', 'x'), {
    must: ['bonjour', '/salut/'],
    never: ['hello'],
    problems: [],
    scored: true,
  });
  const prose = parseCriteria('Keep unrelated content.', 'x');
  assert.equal(prose.scored, false);
  assert.deepEqual([prose.must, prose.never], [[], []]);
  assert.equal(parseCriteria('Must have: /(a+)+/', 'x').problems.length, 1);
});

test('an API manifest run sends the frozen version as system instruction, also after the file changes, and stays out of Compare runs', async () => {
  const api = await provider(body => ({
      content: body.messages[0].content.includes('French') ? 'bonjour' : 'hello',
    })),
    f = fixture(api.url);
  try {
    const m = f.manifest(),
      run = f.behavior().fromManifest(f.w.id, { manifestId: m.id, attempts: 1 });
    assert.equal(run.manifestId, m.id);
    assert.equal(run.route, 'api');
    assert.deepEqual(run.tests[0], { title: 'Greeting', task: 'Greet the user.', must: ['bonjour'], never: ['hello'] });
    assert.equal(run.left.contentHash, m.left.provenance.contentHash);
    assert.equal(run.right.contentHash, m.right.provenance.contentHash);
    // The source on disk changes after the manifest: the run keeps the bytes it was prepared with.
    fs.writeFileSync(path.join(f.root, 'AGENTS.md'), 'Version C: answer in German.');
    const a = await f.behavior().call(run.id, { test: 0, side: 'a', attempt: 1 }),
      b = await f.behavior().call(run.id, { test: 0, side: 'b', attempt: 1 });
    assert.deepEqual(
      api.seen.map(s => s.messages),
      [
        [
          { role: 'system', content: 'Version A: always answer in French.' },
          { role: 'user', content: 'Greet the user.' },
        ],
        [
          { role: 'system', content: 'Version B: always answer in English.' },
          { role: 'user', content: 'Greet the user.' },
        ],
      ],
    );
    assert.deepEqual([a.ok, a.answer, b.ok, b.answer], [true, 'bonjour', false, 'hello']);
    assert.equal(a.unscored, undefined);
    assert.equal(f.behavior().manifestRuns(f.w.id, m.id)[0].calls.length, 2);
    assert.deepEqual(f.behavior().runs(f.w.id), []);
    assert.deepEqual(f.behavior().runs(f.w.id, run.left.contentHash, run.right.contentHash), []);
    // The manifest itself is not rewritten by running it.
    assert.deepEqual(new TrialStore(f.store).manifest(f.w.id, m.id), m);
  } finally {
    f.done();
    await api.close();
  }
});

test('a manifest run never counts an unscored or cut-off answer as a pass', async () => {
  const api = await provider(body =>
      body.messages[0].content.includes('French') ? { content: 'bonjour' } : { content: 'bonj', finish: 'length' },
    ),
    f = fixture(api.url);
  try {
    const prose = f.manifest({}, 'Answer politely.'),
      unscored = f.behavior().fromManifest(f.w.id, { manifestId: prose.id, attempts: 1 }),
      call = await f.behavior().call(unscored.id, { test: 0, side: 'a', attempt: 1 });
    assert.deepEqual([call.ok, call.unscored, call.answer, call.error], [false, true, 'bonjour', undefined]);
    const cut = f.behavior().fromManifest(f.w.id, { manifestId: f.manifest({}, 'Must have: bonj').id, attempts: 1 }),
      truncated = await f.behavior().call(cut.id, { test: 0, side: 'b', attempt: 1 });
    assert.equal(truncated.ok, false);
    assert.equal(truncated.truncated, true);
    assert.equal(truncated.answer, 'bonj');
    assert.match(truncated.error!, /giới hạn token/);
  } finally {
    f.done();
    await api.close();
  }
});

test('a manifest run is refused before it exists when its tool or provider cannot run', () => {
  const f = fixture();
  try {
    const count = () => (f.store.db.prepare('SELECT count(*) AS n FROM behavior_runs').get() as any).n;
    const refuse = (config: Partial<TrialConfigInput>, pattern: RegExp) =>
      assert.throws(
        () => f.behavior().fromManifest(f.w.id, { manifestId: f.manifest(config).id, attempts: 1 }),
        pattern,
      );
    refuse({ provider: 'nobody' }, /không có trong Cài đặt AI/);
    refuse({ provider: 'claude-cli' }, /không có trong Cài đặt AI/);
    refuse({ route: 'cli', provider: 'codex' }, /Tuyến CLI chỉ chạy bằng/);
    refuse({ route: 'cli', provider: 'agy-cli' }, /Không tìm thấy công cụ agy-cli/);
    f.setState({ providers: { custom: { id: 'custom', name: 'x', enabled: false, apiKey: 'k' } as any } });
    refuse({}, /đang tắt/);
    f.setState({ providers: { custom: { id: 'custom', name: 'x', enabled: true, apiKey: '' } as any } });
    refuse({}, /chưa có API key/);
    assert.throws(() => f.behavior().fromManifest(f.w.id, { manifestId: 'missing', attempts: 1 }), /không tồn tại/);
    assert.throws(() => f.behavior().fromManifest(f.w.id, { manifestId: 'x', attempts: 9 }), /Số lần chạy/);
    assert.equal(count(), 0);
  } finally {
    f.done();
  }
});

test('a CLI manifest run writes the frozen version as AGENTS.md in a copy of its sample folder, pasted text included', async () => {
  const f = fixture();
  try {
    fakeCli(
      f.bin,
      'claude',
      `console.log(JSON.stringify({is_error:false,result:fs.readFileSync('AGENTS.md','utf8')+' | '+fs.readFileSync('notes.txt','utf8')+' | '+input}));`,
    );
    const m = f.manifest(
        { route: 'cli', provider: 'claude-cli', model: 'default', sampleWorkspaceId: f.w.id },
        'Must have: French',
      ),
      run = f.behavior().fromManifest(f.w.id, { manifestId: m.id, attempts: 1 });
    assert.equal(run.route, 'cli');
    assert.equal(run.sample?.name, 'files');
    const a = await f.behavior().call(run.id, { test: 0, side: 'a', attempt: 1 }),
      b = await f.behavior().call(run.id, { test: 0, side: 'b', attempt: 1 });
    assert.equal(a.answer, 'Version A: always answer in French. | sample note | Greet the user.');
    assert.equal(b.answer, 'Version B: always answer in English. | sample note | Greet the user.');
    assert.deepEqual([a.ok, b.ok], [true, false]);
  } finally {
    f.done();
  }
});

test('a stopped call, a failed write and a restart keep no false result and call no model by themselves', async () => {
  const api = await provider(() => ({ content: 'bonjour' })),
    f = fixture(api.url);
  try {
    const m = f.manifest(),
      run = f.behavior().fromManifest(f.w.id, { manifestId: m.id, attempts: 2 });
    // Stop while the provider has not answered: nothing is kept.
    api.hold(true);
    const stop = new AbortController(),
      pending = f.behavior().call(run.id, { test: 0, side: 'a', attempt: 1 }, stop.signal);
    while (!api.seen.length) await new Promise(r => setTimeout(r, 10));
    stop.abort();
    await assert.rejects(pending, /Đã dừng/);
    api.release();
    api.hold(false);
    assert.equal(f.behavior().run(run.id).calls.length, 0);
    // A write that fails reports the error and keeps no call.
    f.store.db.exec(
      "CREATE TEMP TRIGGER refuse BEFORE INSERT ON behavior_calls BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    );
    await assert.rejects(f.behavior().call(run.id, { test: 0, side: 'a', attempt: 1 }), /disk full/);
    f.store.db.exec('DROP TRIGGER refuse');
    assert.equal(f.behavior().run(run.id).calls.length, 0);
    await f.behavior().call(run.id, { test: 0, side: 'a', attempt: 1 });
    const requests = api.seen.length;
    f.restart();
    const [restored] = f.behavior().manifestRuns(f.w.id, m.id);
    assert.equal(restored.id, run.id);
    assert.deepEqual(
      restored.calls.map(c => [c.side, c.attempt, c.ok]),
      [['a', 1, true]],
    );
    assert.equal(api.seen.length, requests);
    // The run continues from the manifest after the restart.
    assert.equal((await f.behavior().call(run.id, { test: 0, side: 'b', attempt: 1 })).ok, true);
  } finally {
    f.done();
    await api.close();
  }
});
