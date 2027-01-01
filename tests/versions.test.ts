import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore } from '../backend/workspace';
import { ChangelogStore } from '../backend/changelog';
import { VersionStore } from '../backend/versions';
import { parseResult } from '../backend/llm-operation';
import { compareLabels, lineageOrder, suggestKind, suggestLabel, suggestParent } from '../src/version-lineage';

test('Version labels: suggestions from file names, numeric order and nearest lower parent', () => {
  assert.equal(suggestLabel('a/chatgpt v8.4.1-near.txt'), 'v8.4.1-near');
  assert.equal(suggestLabel('notes.md'), undefined);
  assert.equal(suggestKind('v8.0'), 'major');
  assert.equal(suggestKind('v8.4'), 'patch');
  assert.ok(compareLabels('v8.10', 'v8.9') > 0);
  assert.equal(
    suggestParent(
      'v8.10',
      ['v8.2', 'v8.9', 'v9.0'].map(label => ({ label })),
    )?.label,
    'v8.9',
  );
  assert.equal(suggestParent('v1.0', [{ label: 'v1.0-alt' }]), undefined);
});

test('Lineage order: a line keeps its depth and a distilled branch is indented before it continues', () => {
  const v = (id: string, parentId: string | null, target = 'full', relation = 'succeeds') => ({
    id,
    label: id,
    target,
    parentId,
    relation,
  });
  assert.deepEqual(
    lineageOrder([v('v1', null), v('v2', 'v1'), v('v1-go', 'v1', 'go', 'distilled')]).map(x => [x.version.id, x.depth]),
    [
      ['v1', 0],
      ['v1-go', 1],
      ['v2', 0],
    ],
  );
});

test('Version store: immutable snapshot, one active per target, lineage guards, restart and evidence-based runtime', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-versions-')),
    root = path.join(dir, 'root'),
    data = path.join(dir, 'data');
  fs.mkdirSync(root);
  for (const [name, text] of [
    ['ci v1.0.txt', 'one\n'],
    ['ci v1.1.txt', 'one\ntwo\n'],
  ])
    fs.writeFileSync(path.join(root, name), text);
  let store = new WorkspaceStore(data);
  try {
    const workspaceId = store.register(root).id,
      docs = store.scan(workspaceId).documents;
    const items = docs.map(d => ({
      documentId: d.id,
      expectedHash: d.currentHash,
      label: suggestLabel(d.relativePath)!,
      kind: 'patch' as const,
    }));
    let versions = new VersionStore(store);
    const request = { workspaceId, target: 'chatgpt:paid', status: 'experiment' as const, suggestParents: true, items };
    assert.throws(() => versions.register({ ...request, status: 'active' }), /một bản hiện hành/);
    assert.throws(() => versions.register({ ...request, items: [{ ...items[0], expectedHash: 'x' }] }), /đã thay đổi/);
    let [a, b] = versions.register(request);
    assert.equal(b.parentId, a.id);
    assert.equal(b.parentBasis, 'suggested');
    assert.equal(b.file, 'same');
    assert.throws(() => versions.register({ ...request, items: [items[0]] }), /đã có trong hồ sơ/);
    assert.throws(() => versions.patch(workspaceId, a.id, { parentId: b.id }), /vòng lặp/);
    assert.throws(() => versions.remove(workspaceId, a.id), /làm cha/);
    versions.patch(workspaceId, a.id, { status: 'active' });
    [a, b] = versions.patch(workspaceId, b.id, { status: 'active', parentId: a.id });
    assert.deepEqual([a.status, b.status, b.parentBasis], ['archived', 'active', 'confirmed']);

    const log = new ChangelogStore(store);
    const change = log.record({
      workspaceId,
      left: { kind: 'revision', revisionId: a.revisionId },
      right: { kind: 'revision', revisionId: b.revisionId },
      leftHash: a.contentHash,
      rightHash: b.contentHash,
    });
    assert.deepEqual(log.manual({ workspaceId, text: 'Thêm dòng', changeIds: [change.id] }).evidence[0].labels, {
      left: 'v1.0',
      right: 'v1.1',
    });
    assert.deepEqual(versions.list(workspaceId)[1].runtime, []);

    fs.writeFileSync(path.join(root, 'ci v1.1.txt'), 'changed\n');
    store.scan(workspaceId);
    store.close();
    store = new WorkspaceStore(data);
    versions = new VersionStore(store);
    const after = versions.list(workspaceId)[1];
    assert.equal(after.file, 'changed');
    assert.equal(store.revision(after.revisionId).content, 'one\ntwo\n');
    assert.equal(versions.remove(workspaceId, b.id).length, 1);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Parity result: quotes are checked per side and an unknown status is not treated as kept', () => {
  const source: any = {
    selections: [{ selectedText: 'Không bịa nguồn.\nNêu cả hai bên.' }, { selectedText: 'Không bịa nguồn.' }],
  };
  const base = { guarantee: 'g', sourceQuote: 'Không bịa nguồn.', status: 'kept', targetQuote: 'Không bịa nguồn.' };
  const run = (g: any) => {
    const r = parseResult('parity', JSON.stringify({ guarantees: [{ ...base, ...g }] }), source);
    return r.operation === 'parity' ? r.guarantees[0] : assert.fail();
  };
  assert.equal(run({}).quoteVerified, true);
  assert.equal(run({ targetQuote: '' }).quoteVerified, false);
  assert.equal(run({ sourceQuote: 'Nêu cả hai bên.', status: 'missing', targetQuote: '' }).quoteVerified, true);
  assert.equal(run({ targetQuote: 'Nêu cả hai bên.' }).quoteVerified, false);
  assert.equal(run({ status: 'maybe' }).status, 'unclear');
});
