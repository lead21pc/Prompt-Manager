import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { WorkspaceStore } from '../backend/workspace';
import { ChangelogStore } from '../backend/changelog';
import { workspaceApi } from '../backend/workspace-api';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m3-')),
    root = path.join(dir, 'corpus'),
    data = path.join(dir, 'data');
  fs.mkdirSync(root);
  let store = new WorkspaceStore(data),
    log = new ChangelogStore(store);
  const workspace = store.register(root);
  function doc(name: string, content: string) {
    fs.writeFileSync(path.join(root, name), content);
    const d = store.scan(workspace.id).documents.find(d => d.relativePath === name)!;
    return store.open(d.id);
  }
  function change(name: string) {
    const a = doc(name, 'same\nold rule\n'),
      b = store.save(a.document.id, 'same\nnew rule\n', a.hash);
    return log.record({
      workspaceId: workspace.id,
      left: { kind: 'revision', revisionId: a.revisions[0].id },
      right: { kind: 'current', documentId: a.document.id },
      leftHash: a.hash,
      rightHash: b.hash,
    });
  }
  return {
    dir,
    root,
    data,
    workspace,
    doc,
    change,
    get store() {
      return store;
    },
    get log() {
      return log;
    },
    restart() {
      store.close();
      store = new WorkspaceStore(data);
      log = new ChangelogStore(store);
    },
    close() {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
test('M3 offline: restart proposed/accepted/rejected, multi-document evidence, freeze CURRENT, deletion, broken bytes, accepted edit lock/reopen', () => {
  const f = fixture();
  try {
    const a = f.change('a.md'),
      b = f.change('b.md');
    assert.equal(a.right.kind, 'current');
    assert.equal(a.right.revisionId, undefined);
    assert.ok(a.right.snapshotRevisionId);
    const entry = f.log.manual({ workspaceId: f.workspace.id, text: 'Hai thay đổi', changeIds: [a.id] });
    f.log.attach(f.workspace.id, entry.id, [b.id]);
    f.restart();
    let e = f.log.entry(f.workspace.id, entry.id);
    assert.equal(e.status, 'proposed');
    assert.equal(e.evidence.length, 2);
    f.log.patch(f.workspace.id, e.id, { text: 'Đã duyệt', status: 'accepted' });
    f.restart();
    fs.writeFileSync(path.join(f.root, 'a.md'), 'LATER CURRENT');
    fs.unlinkSync(path.join(f.root, 'b.md'));
    f.store.scan(f.workspace.id);
    e = f.log.entry(f.workspace.id, entry.id);
    assert.equal(e.text, 'Đã duyệt');
    assert.ok(e.acceptedAt);
    assert.ok(e.evidence.every(x => x.available));
    assert.equal(f.log.resolve(a).comparison!.rows.find(r => r.factId)?.newText, 'new rule');
    assert.throws(() => f.log.patch(f.workspace.id, e.id, { text: 'silently replace' }), /khóa/);
    assert.throws(() => f.log.attach(f.workspace.id, e.id, [a.id]), /proposed/);
    assert.throws(() => f.log.patch(f.workspace.id, e.id, { reopen: true, text: 'replace' }), /thao tác riêng/);
    f.log.patch(f.workspace.id, e.id, { reopen: true });
    assert.equal(f.log.entry(f.workspace.id, e.id).text, 'Đã duyệt');
    f.log.patch(f.workspace.id, e.id, { text: 'Chỉnh sửa rõ ràng', status: 'accepted' });
    const rejected = f.log.manual({ workspaceId: f.workspace.id, text: 'Không dùng', changeIds: [a.id] });
    f.log.patch(f.workspace.id, rejected.id, { status: 'rejected' });
    f.restart();
    assert.equal(f.log.entry(f.workspace.id, rejected.id).status, 'rejected');
    assert.throws(() => f.log.patch(f.workspace.id, rejected.id, { status: 'accepted' }), /khóa/);
    const snapshot = f.store.revision(a.left.snapshotRevisionId).revision.snapshotRef;
    fs.chmodSync(path.join(f.store.snapshots, snapshot), 0o600);
    fs.unlinkSync(path.join(f.store.snapshots, snapshot));
    e = f.log.entry(f.workspace.id, entry.id);
    assert.equal(e.status, 'accepted');
    assert.equal(e.evidence.find(x => x.change.id === a.id)!.available, false);
    assert.match(e.evidence[0].error || e.evidence[1].error!, /Evidence unavailable/);
  } finally {
    f.close();
  }
});
test('M3 validation: no changes, forged/stale sources, foreign workspace, zero/broken evidence, dates, transition and no automatic history', () => {
  const f = fixture();
  try {
    const a = f.doc('source.md', 'old'),
      source = { kind: 'current' as const, documentId: a.document.id };
    f.store.compare(source, source);
    assert.equal(f.log.changes(f.workspace.id).length, 0);
    assert.throws(
      () =>
        f.log.record({ workspaceId: f.workspace.id, left: source, right: source, leftHash: a.hash, rightHash: a.hash }),
      /Không có thay đổi/,
    );
    const c = f.change('change.md');
    const ids = [c.id];
    assert.throws(() => f.log.manual({ workspaceId: f.workspace.id, text: 'No evidence', changeIds: [] }), /Change ID/);
    assert.throws(
      () => f.log.manual({ workspaceId: f.workspace.id, text: 'Fake', changeIds: ['fake'] }),
      /không tồn tại/,
    );
    const other = path.join(f.dir, 'other');
    fs.mkdirSync(other);
    const w = f.store.register(other);
    assert.throws(() => f.log.manual({ workspaceId: w.id, text: 'Foreign', changeIds: ids }), /không tồn tại/);
    const b = f.doc('other.md', 'new');
    assert.throws(
      () =>
        f.log.record({
          workspaceId: w.id,
          left: source,
          right: { kind: 'current', documentId: b.document.id },
          leftHash: a.hash,
          rightHash: b.hash,
        }),
      /workspace/,
    );
    assert.throws(
      () =>
        f.log.record({
          workspaceId: f.workspace.id,
          left: source,
          right: { kind: 'current', documentId: b.document.id },
          leftHash: 'fake',
          rightHash: b.hash,
        }),
      /đã cũ/,
    );
    const e = f.log.manual({
      workspaceId: f.workspace.id,
      text: 'Date',
      changeIds: ids,
      proposedHistoricalDate: { value: '2026-01-02', basis: 'Người dùng nhập', uncertainty: 'Chưa đối chiếu nguồn' },
    });
    assert.equal(e.metadata.proposedHistoricalDate?.source, 'user');
    assert.equal(e.metadata.proposedHistoricalDate?.status, 'proposed');
    assert.throws(() => f.log.patch(f.workspace.id, e.id, { status: 'fake' }), /trạng thái/);
    assert.throws(() => f.log.patch(f.workspace.id, e.id, { origin: 'llm' }), /Trường/);
    assert.throws(
      () =>
        f.log.patch(f.workspace.id, e.id, {
          proposedHistoricalDate: { value: '2026-02-30', basis: 'x', uncertainty: 'x' },
        }),
      /Ngày/,
    );
    const accepted = f.log.patch(f.workspace.id, e.id, { status: 'accepted' });
    assert.equal(accepted.metadata.proposedHistoricalDate?.status, 'proposed');
    f.store.db.prepare('DELETE FROM changelog_evidence WHERE entryId=?').run(e.id);
    f.log.patch(f.workspace.id, e.id, { reopen: true });
    assert.throws(() => f.log.patch(f.workspace.id, e.id, { status: 'accepted' }), /evidence/);
  } finally {
    f.close();
  }
});
test('M3 migration: populated v1 upgrade, repeat reopen, additive data preservation, transactional failure/newer/corrupt refusal', () => {
  const f = fixture();
  try {
    const c = f.change('keep.md'),
      revision = f.store.revisions(c.left.documentId)[0];
    f.store.db.exec(
      'DROP TABLE behavior_calls; DROP TABLE behavior_runs; DROP TABLE drafts; DROP TABLE recovery; ALTER TABLE documents DROP COLUMN kind; ALTER TABLE documents DROP COLUMN kindBasis; DROP TABLE instruction_versions; DROP TABLE changelog_evidence; DROP TABLE changelog_entries; DROP TABLE changes; PRAGMA user_version=1',
    );
    f.restart();
    assert.equal((f.store.db.prepare('PRAGMA user_version').get() as any).user_version, 5);
    assert.equal(f.store.revision(revision.id).content, 'same\nold rule\n');
    f.restart();
    assert.equal(f.store.documents(f.workspace.id).length, 1);
    f.store.db.exec(
      'DROP TABLE behavior_calls; DROP TABLE behavior_runs; DROP TABLE drafts; DROP TABLE recovery; ALTER TABLE documents DROP COLUMN kind; ALTER TABLE documents DROP COLUMN kindBasis; DROP TABLE instruction_versions; DROP TABLE changelog_evidence; DROP TABLE changes; PRAGMA user_version=1',
    );
    assert.throws(() => f.restart(), /already exists/);
    // Failed upgrade must roll back creation of changes and leave the version unchanged.
    const db = new DatabaseSync(path.join(f.data, 'workspace.sqlite'));
    assert.equal((db.prepare('PRAGMA user_version').get() as any).user_version, 1);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='changes'").get(), undefined);
    db.exec('PRAGMA user_version=99');
    db.close();
    assert.throws(() => new WorkspaceStore(f.data), /Schema mới hơn/);
    const malformed = path.join(f.dir, 'malformed');
    fs.mkdirSync(malformed);
    const malformedDb = new DatabaseSync(path.join(malformed, 'workspace.sqlite'));
    malformedDb.exec('CREATE TABLE workspaces(id TEXT); PRAGMA user_version=1');
    malformedDb.close();
    assert.throws(() => new WorkspaceStore(malformed));
    const check = new DatabaseSync(path.join(malformed, 'workspace.sqlite'));
    assert.equal((check.prepare('PRAGMA user_version').get() as any).user_version, 1);
    assert.equal(check.prepare("SELECT name FROM sqlite_master WHERE name='changes'").get(), undefined);
    check.close();
    const bad = path.join(f.dir, 'bad');
    fs.mkdirSync(bad);
    const file = path.join(bad, 'workspace.sqlite');
    fs.writeFileSync(file, 'corrupt');
    assert.throws(() => new WorkspaceStore(bad));
    assert.equal(fs.readFileSync(file, 'utf8'), 'corrupt');
  } finally {
    try {
      f.close();
    } catch {
      fs.rmSync(f.dir, { recursive: true, force: true });
    }
  }
});
test('M3 LLM: shared stub provider, relevant diff, provenance, proposed only, edit/origin, date uncertainty, malformed/error/timeout/no-key', async () => {
  const f = fixture();
  let mode = 'success';
  const calls: any[] = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const call = JSON.parse(body);
    calls.push(call);
    if (mode === 'error') {
      res.writeHead(503);
      res.end('private');
      return;
    }
    if (mode === 'current') fs.writeFileSync(path.join(f.root, 'source.md'), 'changed during request');
    const value: any = { entry: 'Đề xuất', rationale: 'Diễn giải từ diff', uncertainties: ['Chưa kiểm chứng runtime'] };
    if (mode === 'date')
      value.proposedHistoricalDate = {
        value: '2020-01-01',
        basis: 'Suy đoán chưa xác minh',
        uncertainty: 'Không có bằng chứng ngày',
      };
    res.end(
      JSON.stringify({
        model: 'actual-stub',
        choices: [{ message: { content: mode === 'bad' ? '{bad' : mode === 'shape' ? '{}' : JSON.stringify(value) } }],
      }),
    );
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const state = {
    providers: {
      openai: {
        id: 'openai',
        name: 'Stub',
        enabled: true,
        apiKey: 'fixture-key',
        defaultModel: 'stub',
        baseUrl: `http://127.0.0.1:${(server.address() as any).port}/v1`,
      },
    },
  };
  try {
    const a = f.doc('source.md', '# Head\nunchanged private context\nold'),
      b = f.store.save(a.document.id, '# Head\nunchanged private context\nnew', a.hash);
    const c = f.log.record({
      workspaceId: f.workspace.id,
      left: { kind: 'revision', revisionId: a.revisions[0].id },
      right: { kind: 'current', documentId: a.document.id },
      leftHash: a.hash,
      rightHash: b.hash,
    });
    const request = { workspaceId: f.workspace.id, changeIds: [c.id], provider: 'openai', model: 'stub' };
    const e = await f.log.propose(request, state);
    assert.equal(e.status, 'proposed');
    assert.equal(e.acceptedAt, null);
    assert.equal(e.metadata.proposedHistoricalDate, undefined);
    assert.equal(e.metadata.generation!.actualModel, 'actual-stub');
    assert.equal(e.metadata.generation!.sources[0].rightHash, b.hash);
    assert.doesNotMatch(calls[0].messages[1].content, /unchanged private context/);
    assert.match(calls[0].messages[1].content, /oldText/);
    assert.match(calls[0].messages[0].content, /NOT historical/);
    assert.equal(JSON.stringify(e).includes('fixture-key'), false);
    const edited = f.log.patch(f.workspace.id, e.id, { text: 'Người dùng chỉnh', status: 'accepted' });
    assert.equal(edited.origin, 'llm');
    assert.equal(edited.metadata.generation!.originalText, 'Đề xuất');
    mode = 'date';
    const dated = await f.log.propose(request, state);
    const accepted = f.log.patch(f.workspace.id, dated.id, { status: 'accepted' });
    assert.equal(accepted.metadata.proposedHistoricalDate?.status, 'proposed');
    mode = 'current';
    const frozen = await f.log.propose(request, state);
    assert.equal(frozen.evidence[0].change.right.contentHash, b.hash);
    assert.equal(frozen.evidence[0].comparison!.rows.find(r => r.factId)?.newText, 'new');
    const before = f.log.entries(f.workspace.id).length;
    mode = 'bad';
    await assert.rejects(f.log.propose(request, state), /JSON/);
    mode = 'shape';
    await assert.rejects(f.log.propose(request, state), /Cấu trúc/);
    mode = 'error';
    await assert.rejects(f.log.propose(request, state), /HTTP 503/);
    await assert.rejects(f.log.propose(request, { providers: {} }), /API key/);
    const timeout = AbortSignal.timeout;
    AbortSignal.timeout = () => AbortSignal.abort(new DOMException('Timeout', 'TimeoutError'));
    try {
      await assert.rejects(f.log.propose(request, state), /did not answer within 180 seconds/);
    } finally {
      AbortSignal.timeout = timeout;
    }
    assert.equal(f.log.entries(f.workspace.id).length, before);
    f.restart();
    assert.equal(f.log.entry(f.workspace.id, e.id).origin, 'llm');
  } finally {
    await new Promise<void>(r => server.close(() => r()));
    f.close();
  }
});
test('M3 HTTP: record/list/evidence/manual/patch endpoints, validation and workspace boundaries', async () => {
  const f = fixture();
  const c = f.change('http.md');
  const previous = process.env.PROMPT_MANAGER_WORKSPACE_DATA;
  process.env.PROMPT_MANAGER_WORKSPACE_DATA = f.data;
  const router = workspaceApi(),
    app = express();
  app.use('/api/local', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(r => server.once('listening', r));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api/local`;
  const send = (route: string, body: unknown, method = 'POST') =>
    fetch(base + route, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const e = (await (
      await send('/changelog/entries', { workspaceId: f.workspace.id, text: 'HTTP', changeIds: [c.id] })
    ).json()) as any;
    assert.equal(
      (await send(`/changelog/entries/${e.id}`, { workspaceId: f.workspace.id, status: 'accepted' }, 'PATCH')).status,
      200,
    );
    assert.equal(
      (await send(`/changelog/entries/${e.id}/evidence`, { workspaceId: f.workspace.id, changeIds: [c.id] })).status,
      400,
    );
    assert.equal(
      ((await (await fetch(base + `/changes/${c.id}?workspaceId=${f.workspace.id}`)).json()) as any).available,
      true,
    );
    assert.equal(((await (await fetch(base + `/changes?workspaceId=${f.workspace.id}`)).json()) as any[]).length, 1);
    assert.equal(
      ((await (await fetch(base + `/changelog/entries?workspaceId=${f.workspace.id}`)).json()) as any[])[0].status,
      'accepted',
    );
    assert.equal((await send('/changes', {})).status, 400);
    assert.equal(
      (
        await send('/changelog/propose', {
          workspaceId: f.workspace.id,
          changeIds: [c.id],
          provider: 'openai',
          model: 'stub',
        })
      ).status,
      502,
    );
  } finally {
    await new Promise<void>(r => server.close(() => r()));
    router.close();
    if (previous === undefined) delete process.env.PROMPT_MANAGER_WORKSPACE_DATA;
    else process.env.PROMPT_MANAGER_WORKSPACE_DATA = previous;
    f.close();
  }
});

test('M3 source pairs: revision/revision, revision/CURRENT, CURRENT/revision, CURRENT/CURRENT preserve both document identities', () => {
  const f = fixture();
  try {
    const a = f.doc('a.md', 'before'),
      b = f.doc('b.md', 'after');
    const sources = (d: typeof a) => [
      { kind: 'current' as const, documentId: d.document.id },
      { kind: 'revision' as const, revisionId: d.revisions[0].id },
    ];
    for (const left of sources(a))
      for (const right of sources(b)) {
        const c = f.log.record({ workspaceId: f.workspace.id, left, right, leftHash: a.hash, rightHash: b.hash });
        assert.equal(c.left.kind, left.kind);
        assert.equal(c.right.kind, right.kind);
        assert.equal(c.left.documentId, a.document.id);
        assert.equal(c.right.documentId, b.document.id);
        const evidence = f.log.resolve(c);
        assert.equal(evidence.available, true);
        assert.equal(evidence.comparison!.rows[0].oldText, 'before');
        assert.equal(evidence.comparison!.rows[0].newText, 'after');
      }
    fs.writeFileSync(path.join(f.root, 'b.md'), 'newer');
    assert.throws(
      () =>
        f.log.record({
          workspaceId: f.workspace.id,
          left: sources(a)[0],
          right: sources(b)[0],
          leftHash: a.hash,
          rightHash: b.hash,
        }),
      /đã cũ/,
    );
    assert.equal(f.log.changes(f.workspace.id).length, 4);
  } finally {
    f.close();
  }
});
