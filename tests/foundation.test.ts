import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { WorkspaceStore } from '../backend/workspace';
import { documentDiff } from '../backend/document-diff';
import { callProvider } from '../backend/execution';

const pairs = (before: string, after: string) => documentDiff(before, after).rows.map(r => [r.oldText, r.newText]);

test('Diff: an inserted or removed line does not shift the pairing of the edited line next to it', () => {
  assert.deepEqual(
    pairs('A\nBe polite and concise.\nZ', 'A\nNEW RULE: cite sources.\nBe polite and very concise.\nZ'),
    [
      ['A', 'A'],
      [undefined, 'NEW RULE: cite sources.'],
      ['Be polite and concise.', 'Be polite and very concise.'],
      ['Z', 'Z'],
    ],
  );
  assert.deepEqual(pairs('Trích dẫn nguồn.\nLuôn trả lời ngắn gọn.', 'Luôn trả lời thật ngắn gọn.'), [
    ['Trích dẫn nguồn.', undefined],
    ['Luôn trả lời ngắn gọn.', 'Luôn trả lời thật ngắn gọn.'],
  ]);
  // Nothing similar: keep the positional pairing, one fact, and exact line numbers.
  assert.deepEqual(pairs('one\ntwo', 'three\nfour'), [
    ['one', 'three'],
    ['two', 'four'],
  ]);
  const before = Array.from({ length: 60 }, (_, i) => `rule ${i} alpha beta`),
    after = ['intro', ...before.map(l => l + ' gamma')];
  const diff = documentDiff(before.join('\n'), after.join('\n'));
  assert.equal(diff.facts.length, 1);
  assert.deepEqual(
    diff.rows.map(r => r.oldLine).filter(Boolean),
    before.map((_, i) => i + 1),
  );
  assert.deepEqual(
    diff.rows.map(r => r.newLine).filter(Boolean),
    after.map((_, i) => i + 1),
  );
  assert.ok(diff.rows.slice(1).every(r => r.newText === r.oldText + ' gamma'));
});

test('Snapshot: a partial file from an interrupted write is repaired from the matching source and leaves no temporaries', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-snapshot-'));
  const root = path.join(directory, 'root');
  fs.mkdirSync(root);
  const store = new WorkspaceStore(path.join(directory, 'data'));
  try {
    const content = '# hello\nworld';
    fs.writeFileSync(path.join(root, 'a.md'), content);
    const target = path.join(store.snapshots, createHash('sha256').update(content).digest('hex'));
    fs.writeFileSync(target, '# he', { mode: 0o400 });
    const scan = store.scan(store.register(root).id);
    assert.deepEqual(scan.errors, []);
    const opened = store.open(scan.documents[0].id);
    assert.equal(store.revision(opened.revisions[0].id).content, content);
    assert.deepEqual(fs.readdirSync(store.snapshots), [path.basename(target)]);
    // Damage without matching source bytes is still reported, never replaced.
    fs.writeFileSync(path.join(root, 'a.md'), 'different');
    fs.chmodSync(target, 0o600);
    fs.writeFileSync(target, 'damaged');
    store.open(opened.document.id);
    assert.throws(() => store.revision(opened.revisions[0].id), /hỏng/);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Provider: Anthropic requests omit sampling parameters; truncation and refusal are reported', async () => {
  const calls: any[] = [];
  let reply: any;
  const stub = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    calls.push(JSON.parse(text));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(reply));
  });
  stub.listen(0, '127.0.0.1');
  await once(stub, 'listening');
  const baseUrl = `http://127.0.0.1:${(stub.address() as any).port}/v1`;
  const state: any = {
    providers: Object.fromEntries(
      ['anthropic', 'openai'].map(id => [
        id,
        { id, name: id, enabled: true, apiKey: 'fixture', baseUrl, defaultModel: 'm' },
      ]),
    ),
  };
  const call = (provider: string) =>
    callProvider(
      { systemInstruction: 's', modelConfig: { provider, modelName: 'm', temperature: 0.2, topP: 0.9 } },
      'hi',
      state,
    );
  try {
    reply = {
      model: 'm',
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: 'ok' },
      ],
    };
    const ok = await call('anthropic');
    assert.equal(ok.text, 'ok');
    assert.equal(ok.truncated, false);
    assert.equal('temperature' in calls[0], false);
    assert.equal('top_p' in calls[0], false);
    assert.equal(calls[0].max_tokens, 16000);
    reply = { ...reply, stop_reason: 'max_tokens' };
    assert.equal((await call('anthropic')).truncated, true);
    reply = { stop_reason: 'refusal', content: [] };
    assert.match((await call('anthropic')).error!, /declined/);
    reply = { choices: [{ finish_reason: 'length', message: { content: 'par' } }] };
    assert.equal((await call('openai')).truncated, true);
    assert.equal(calls.at(-1).temperature, 0.2);
    assert.equal(calls.at(-1).top_p, 0.9);
  } finally {
    stub.closeAllConnections();
    await new Promise<void>(r => stub.close(() => r()));
  }
});

test('Browser mode: a foreign Host or Origin is refused before any API or key use', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-origin-'));
  process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'legacy.json');
  process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
  process.env.PROMPT_MANAGER_NO_LISTEN = '1';
  delete process.env.PROMPT_MANAGER_PORT;
  const { app, localWorkspaceApi } = await import('../server');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = (server.address() as any).port;
  const status = (headers: Record<string, string>, route = '/api/local/workspaces', method = 'GET') =>
    new Promise<number>((resolve, reject) => {
      http
        .request({ host: '127.0.0.1', port, path: route, method, headers, agent: false }, res => {
          res.resume();
          resolve(res.statusCode!);
        })
        .on('error', reject)
        .end();
    });
  try {
    assert.equal(await status({ Host: `127.0.0.1:${port}` }), 200);
    assert.equal(await status({ Host: `localhost:${port}`, Origin: `http://localhost:${port}` }), 200);
    assert.equal(await status({ Host: `evil.example:${port}`, Origin: `http://evil.example:${port}` }), 403);
    assert.equal(await status({ Host: `127.0.0.1.evil.example:${port}` }), 403);
    assert.equal(await status({ Host: `127.0.0.1:${port}`, Origin: 'https://evil.example' }), 403);
    assert.equal(await status({ Host: `evil.example:${port}` }, '/api/ai/test', 'POST'), 403);
  } finally {
    await new Promise<void>(r => server.close(() => r()));
    localWorkspaceApi.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
