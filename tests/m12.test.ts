import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import express from 'express';
import { WorkspaceStore } from '../backend/workspace';
import { workspaceApi } from '../backend/workspace-api';
import type { ComparisonSource, DocumentComparison } from '../src/workspace-types';

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m12-'));
  const root = path.join(directory, 'corpus');
  fs.mkdirSync(root);
  const store = new WorkspaceStore(path.join(directory, 'metadata'));
  const workspace = store.register(root);
  function document(name: string, content: string) {
    fs.writeFileSync(path.join(root, name), content);
    const doc = store.scan(workspace.id).documents.find(d => d.relativePath === name)!;
    return store.open(doc.id);
  }
  return {
    directory,
    root,
    store,
    workspace,
    document,
    cleanup() {
      store.close();
      fs.rmSync(directory, { recursive: true, force: true });
    },
  };
}
function contents(diff: DocumentComparison) {
  return [
    diff.rows
      .filter(r => r.oldLine !== undefined)
      .map(r => r.oldText)
      .join('\n'),
    diff.rows
      .filter(r => r.newLine !== undefined)
      .map(r => r.newText)
      .join('\n'),
  ];
}

test('M1.2 sources: all cross-document combinations, filesystem CURRENT/hash, historical identity and same source', () => {
  const f = fixture();
  try {
    const a = f.document('FTH_CI_v3.3.md', '# A\nold A');
    const b = f.document('FTH_CI_v3.4.md', '# B\nold B');
    fs.writeFileSync(path.join(f.root, a.document.relativePath), '# A\ncurrent A');
    fs.writeFileSync(path.join(f.root, b.document.relativePath), '# B\ncurrent B');
    const sources = (doc: typeof a): ComparisonSource[] => [
      { kind: 'current', documentId: doc.document.id },
      { kind: 'revision', revisionId: doc.revisions[0].id },
    ];
    for (const left of sources(a))
      for (const right of sources(b)) {
        const diff = f.store.compare(left, right);
        assert.deepEqual(contents(diff), [
          left.kind === 'current' ? '# A\ncurrent A' : a.content,
          right.kind === 'current' ? '# B\ncurrent B' : b.content,
        ]);
        assert.equal(diff.left.documentId, a.document.id);
        assert.equal(diff.right.documentId, b.document.id);
        assert.equal(diff.left.kind, left.kind);
        assert.equal(diff.right.kind, right.kind);
        assert.equal(diff.left.revisionId, left.kind === 'revision' ? left.revisionId : undefined);
        assert.equal(diff.right.revisionId, right.kind === 'revision' ? right.revisionId : undefined);
        for (const [i, source] of [diff.left, diff.right].entries()) {
          assert.equal(source.contentHash, createHash('sha256').update(contents(diff)[i]).digest('hex'));
        }
        assert.deepEqual(diff, f.store.compare(left, right));
      }
    for (const source of sources(a)) assert.equal(f.store.compare(source, source).facts.length, 0);
    const revisions = f.store.revisions(a.document.id);
    assert.equal(revisions.length, 2);
    assert.deepEqual(contents(f.store.diff(revisions[0].id, revisions[1].id)), [a.content, '# A\ncurrent A']);
    assert.equal(f.store.revision(revisions[0].id).content, a.content);
    assert.equal((f.store.db.prepare('PRAGMA user_version').get() as any).user_version, 5);
    assert.deepEqual(
      f.store.db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
        .all()
        .map((r: any) => r.name),
      [
        'behavior_calls',
        'behavior_runs',
        'changelog_entries',
        'changelog_evidence',
        'changes',
        'documents',
        'drafts',
        'instruction_versions',
        'recovery',
        'revisions',
        'state',
        'workspaces',
      ],
    );
  } finally {
    f.cleanup();
  }
});

test('M1.2 type handling: Markdown/YAML/text per side; invalid YAML retains physical diff', () => {
  const f = fixture();
  try {
    const cases = [
      ['a.md', '# Markdown A', 'b.md', '# Markdown B'],
      ['a.yaml', 'left: 1', 'b.yaml', 'right: 2'],
      ['a.md', '# Heading', 'b.yaml', 'right: 2'],
      ['a.txt', '# Plain', 'b.md', '# Heading'],
      ['broken.yaml', 'bad: [', 'b.md', '# Valid'],
    ];
    for (const [an, ac, bn, bc] of cases) {
      const a = f.document(an, ac),
        b = f.document(bn, bc);
      const diff = f.store.compare(
        { kind: 'revision', revisionId: a.revisions.at(-1)!.id },
        { kind: 'current', documentId: b.document.id },
      );
      assert.deepEqual(contents(diff), [ac, bc]);
      assert.ok(diff.facts.length);
      assert.equal(diff.left.type, a.document.type);
      assert.equal(diff.right.type, b.document.type);
      if (an === 'broken.yaml') assert.ok(diff.oldStructure?.error);
      if (bn.endsWith('.md')) assert.equal(diff.newStructure?.entries[0].title, bc.slice(2));
      if (bn.endsWith('.yaml')) assert.equal(diff.newStructure?.entries[1].path, 'right');
      if (an.endsWith('.txt')) assert.equal(diff.oldStructure?.entries[0].title, '');
    }
  } finally {
    f.cleanup();
  }
});

test('M1.2 missing/renamed CURRENT never falls back; snapshots survive; invalid sources fail', () => {
  const f = fixture();
  try {
    const a = f.document('a.md', '# A'),
      b = f.document('b.md', '# B');
    const current: ComparisonSource = { kind: 'current', documentId: a.document.id };
    const revision: ComparisonSource = { kind: 'revision', revisionId: a.revisions[0].id };
    fs.renameSync(path.join(f.root, 'a.md'), path.join(f.root, 'renamed.md'));
    assert.throws(() => f.store.compare(current, revision));
    const scan = f.store.scan(f.workspace.id);
    assert.equal(scan.documents.find(d => d.id === a.document.id)?.relativePath, 'renamed.md');
    assert.equal(f.store.compare(current, revision).facts.length, 0);
    fs.unlinkSync(path.join(f.root, 'renamed.md'));
    f.store.scan(f.workspace.id);
    assert.throws(() => f.store.compare(current, revision));
    assert.equal(f.store.compare(revision, { kind: 'revision', revisionId: b.revisions[0].id }).facts.length, 1);
    for (const bad of [
      undefined,
      null,
      {},
      { kind: 'draft' },
      { kind: 'current', documentId: '' },
      { kind: 'revision', revisionId: 12 },
    ]) {
      assert.throws(() => f.store.compare(bad as any, revision), /Nguồn so sánh không hợp lệ/);
      assert.throws(() => f.store.compare(revision, bad as any), /Nguồn so sánh không hợp lệ/);
    }
  } finally {
    f.cleanup();
  }
});

test('M1.2 HTTP: POST descriptors/provenance and GET compatibility share the same result; malformed input rejected', async () => {
  const f = fixture();
  const a = f.document('a.md', '# A'),
    b = f.document('b.yaml', 'b: 2');
  const previous = process.env.PROMPT_MANAGER_WORKSPACE_DATA;
  process.env.PROMPT_MANAGER_WORKSPACE_DATA = f.store.directory;
  const router = workspaceApi(),
    app = express();
  app.use('/api/local', router);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api/local`;
  const post = (body: unknown) =>
    fetch(base + '/diff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  try {
    const left = { kind: 'revision', revisionId: a.revisions[0].id },
      right = { kind: 'revision', revisionId: b.revisions[0].id };
    const response = await post({ left, right });
    assert.equal(response.status, 200);
    const data = await response.json();
    const get = await fetch(`${base}/diff?old=${left.revisionId}&new=${right.revisionId}`);
    assert.equal(get.status, 200);
    assert.deepEqual(await get.json(), data);
    const current = await post({ left: { kind: 'current', documentId: a.document.id }, right });
    assert.equal(current.status, 200);
    const result = (await current.json()) as any;
    assert.equal(result.left.kind, 'current');
    assert.equal('oldRevisionId' in result, false);
    assert.equal('revisionId' in result.left, false);
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ left, right: { kind: 'revision', revisionId: 'absent' } })).status, 404);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    router.close();
    if (previous === undefined) delete process.env.PROMPT_MANAGER_WORKSPACE_DATA;
    else process.env.PROMPT_MANAGER_WORKSPACE_DATA = previous;
    f.cleanup();
  }
});
