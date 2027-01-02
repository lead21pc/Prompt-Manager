import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore } from '../backend/workspace';
import { TrialStore } from '../backend/trial';
import { newGraphNode } from '../src/graph';

test('named boards create independent managed folders and saved canvases that survive reopening SQLite', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-boards-')),
    metadata = path.join(directory, 'workspace');
  let store = new WorkspaceStore(metadata);
  try {
    const trial = new TrialStore(store),
      a = trial.createBoard('Bảng tiếng Việt'),
      b = trial.createBoard('Bảng tiếng Việt');
    assert.notEqual(a.id, b.id);
    assert.notEqual(a.rootPath, b.rootPath);
    assert.equal(path.dirname(a.rootPath), fs.realpathSync(path.join(directory, 'boards')));
    assert.equal(store.active(), undefined);
    store.activate(a.id);
    const doc = store.create(a.id, 'prompt.md', 'Keep the original file.');
    store.saveDraft(doc.id, 'Recover my draft.', store.open(doc.id).hash);
    const snapshot = {
      version: 2 as const,
      nodes: [
        newGraphNode(
          'source',
          'source-a',
          { x: 10, y: 20 },
          { source: { documentId: '', revisionId: '', text: 'Complete source A.' } },
        ),
      ],
      edges: [],
      viewport: { x: 20, y: 20, zoom: 0.85 },
    };
    trial.saveCanvas(a.id, { expectedRevision: 1, snapshot });
    store.close();
    store = new WorkspaceStore(metadata);
    assert.equal(store.active(), a.id);
    assert.equal(store.draft(doc.id)?.content, 'Recover my draft.');
    assert.equal(fs.readFileSync(path.join(a.rootPath, 'prompt.md'), 'utf8'), 'Keep the original file.');
    assert.deepEqual(new TrialStore(store).list(a.id).canvas, { revision: 2, snapshot });
    assert.deepEqual(new TrialStore(store).list(b.id).canvas?.snapshot.nodes, []);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('board creation rejects invalid names and rolls back the workspace, canvas and empty folder on a storage failure', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-boards-failure-')),
    store = new WorkspaceStore(path.join(directory, 'workspace'));
  try {
    const trial = new TrialStore(store);
    for (const name of ['', '  ', '..', '../escape', 'a\\b', 'a:b', 'a\0b', 'a'.repeat(81), null])
      assert.throws(() => trial.createBoard(name));
    assert.throws(() => trial.createBoard('Valid', { version: 2, nodes: 'bad' }));
    assert.deepEqual(store.list(), []);
    assert.equal(fs.existsSync(path.join(directory, 'boards')), false);
    store.db.exec(
      "CREATE TRIGGER fail_canvas BEFORE INSERT ON state WHEN NEW.key LIKE 'studio:m3:%:canvas' BEGIN SELECT RAISE(ABORT, 'fixture storage failure'); END",
    );
    assert.throws(() => trial.createBoard('Failed board'), /fixture storage failure/);
    assert.deepEqual(store.list(), []);
    assert.deepEqual(fs.readdirSync(path.join(directory, 'boards')), []);
    assert.equal(store.active(), undefined);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('managed board creation refuses a redirected boards directory', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-boards-link-')),
    store = new WorkspaceStore(path.join(directory, 'workspace')),
    target = path.join(directory, 'elsewhere');
  fs.mkdirSync(target);
  try {
    fs.symlinkSync(target, path.join(directory, 'boards'), 'junction');
    assert.throws(() => new TrialStore(store).createBoard('Do not follow'));
    assert.deepEqual(fs.readdirSync(target), []);
    assert.deepEqual(store.list(), []);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
