import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { graphTemplate, migrateCanvas, newGraphNode, ports, validConnection, validateGraph } from '../src/graph';
import type { GraphSnapshot } from '../src/graph';
import { SURFACES } from '../src/trial-types';
import type { CanvasSnapshot } from '../src/trial-types';
import { WorkspaceStore } from '../backend/workspace';
import { TrialStore } from '../backend/trial';

const graph = (): GraphSnapshot => {
  let count = 0;
  return { version: 2, ...graphTemplate('quad', role => `${role}:${++count}`), viewport: { x: 20, y: 30, zoom: 0.8 } };
};
test('text graph: module templates create independent instances and function-specific typed ports without an Editor hub', () => {
  const g = graph();
  assert.equal(g.nodes.filter(n => n.role === 'source').length, 2);
  assert.equal(g.nodes.filter(n => n.role === 'editor').length, 0);
  assert.equal(g.nodes.filter(n => n.role === 'delta-a' || n.role === 'delta-b').length, 2);
  assert.equal(g.edges.length, 4);
  for (const role of ['home', 'set', 'lib', 'log', 'plug'] as const)
    assert.deepEqual(ports(role), { inputs: [], outputs: [] });
  assert.deepEqual(validateGraph(g), g);
  const testing = graphTemplate('testing', role => `${role}:${Math.random()}`);
  assert.ok(testing.nodes.some(n => n.role === 'trial'));
  assert.ok(!testing.nodes.some(n => n.role === 'editor' || n.role === 'diff'));
  assert.equal(testing.edges.filter(e => testing.nodes.find(n => n.id === e.target)?.role === 'trial').length, 4);
});
test('text graph: ports reject wrong types, self-links, cycles, duplicates and missing endpoints', () => {
  const g = graph(),
    source = g.nodes.find(n => n.role === 'source')!,
    diff = g.nodes.find(n => n.role === 'diff')!,
    delta = g.nodes.find(n => n.role === 'delta-a')!;
  assert.equal(
    validConnection(g.nodes, g.edges, {
      source: source.id,
      sourceHandle: 'source',
      target: delta.id,
      targetHandle: 'result',
    }),
    false,
  );
  assert.equal(
    validConnection(g.nodes, g.edges, {
      source: 'missing',
      sourceHandle: 'source',
      target: diff.id,
      targetHandle: 'A',
    }),
    false,
  );
  const a = newGraphNode('editor', 'a'),
    b = newGraphNode('editor', 'b');
  const edge = { id: 'e', source: 'a', sourceHandle: 'source', target: 'b', targetHandle: 'source' };
  assert.equal(
    validConnection([a, b], [edge], { source: 'b', sourceHandle: 'source', target: 'a', targetHandle: 'source' }),
    false,
  );
  assert.throws(() => validateGraph({ ...g, edges: [...g.edges, { ...g.edges[0], id: 'duplicate-target' }] }));
  assert.throws(() => validateGraph({ ...g, nodes: [...g.nodes, g.nodes[0]] }));
  assert.throws(() =>
    validateGraph({
      ...g,
      edges: [{ id: 'x', source: diff.id, sourceHandle: 'result', target: diff.id, targetHandle: 'A' }],
    }),
  );
});
test('text graph: v1 converts full sources, revision references, closed panels, layout and record IDs without requiring Editor', () => {
  const legacy: CanvasSnapshot = {
    version: 1,
    nodes: ['A', 'B', 'editor', 'delta', 'config', 'scenario', 'trial', 'reader'].map((id: any, i) => ({
      id,
      position: { x: i * 140, y: 120 },
      width: 480,
    })),
    active: ['A', 'B', 'trial'],
    placement: Object.fromEntries(
      SURFACES.map(id => [id, id === 'trial' ? 'docked' : 'floating']),
    ) as CanvasSnapshot['placement'],
    viewport: { x: -50, y: 70, zoom: 0.5 },
    reading: 'left',
    comparison: {
      left: { documentId: 'doc', revisionId: 'rev', text: '' },
      right: { documentId: '', revisionId: '', text: 'Complete B\nUnchanged context.' },
      candidates: ['doc'],
      run: 3,
    },
    configId: 'c',
    scenarioId: 's',
    manifestId: 'm',
  };
  const result = migrateCanvas(legacy);
  assert.equal(result.version, 2);
  assert.deepEqual(result.viewport, legacy.viewport);
  assert.equal(result.nodes.find(n => n.id === 'editor')?.role, 'diff');
  assert.equal(result.nodes.find(n => n.id === 'editor')?.visible, false);
  assert.deepEqual(result.nodes.find(n => n.id === 'A')?.params.source, legacy.comparison.left);
  assert.equal(result.nodes.find(n => n.id === 'B')?.params.source?.text, legacy.comparison.right.text);
  assert.deepEqual(result.nodes.find(n => n.id === 'trial')?.params, {
    configId: 'c',
    scenarioId: 's',
    manifestId: 'm',
  });
  assert.equal(result.nodes.find(n => n.id === 'trial')?.placement, 'docked');
  assert.deepEqual(validateGraph(result), result);
});
test('text graph storage: v2 survives restart, keeps the exact v1 backup and old data, and rejects stale or invalid updates atomically', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-store-')),
    root = path.join(directory, 'files');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'rules.md'), '\uFEFFKeep\r\n');
  let store = new WorkspaceStore(path.join(directory, 'data'));
  try {
    const w = store.register(root),
      doc = store.scan(w.id).documents[0];
    store.saveDraft(doc.id, 'Unsaved original document', doc.currentHash);
    const legacy: CanvasSnapshot = {
      version: 1,
      nodes: [],
      active: [],
      placement: Object.fromEntries(SURFACES.map(id => [id, 'floating'])) as CanvasSnapshot['placement'],
      reading: 'document',
      viewport: { x: 0, y: 0, zoom: 1 },
      comparison: {
        left: { documentId: '', revisionId: '', text: 'Full A' },
        right: { documentId: '', revisionId: '', text: 'Full B' },
        candidates: [],
        run: 0,
      },
      configId: '',
      scenarioId: '',
      manifestId: '',
    };
    let trials = new TrialStore(store);
    trials.saveCanvas(w.id, { expectedRevision: 0, snapshot: legacy });
    const key = `studio:m3:${w.id}:canvas`,
      old = store.db.prepare('SELECT value FROM state WHERE key=?').get(key)!.value;
    const snapshot = graph();
    trials.saveCanvas(w.id, { expectedRevision: 1, snapshot });
    assert.equal(store.db.prepare('SELECT value FROM state WHERE key=?').get(key + ':legacy:v1')!.value, old);
    assert.throws(() => trials.saveCanvas(w.id, { expectedRevision: 1, snapshot }), /đã đổi/);
    assert.throws(
      () =>
        trials.saveCanvas(w.id, {
          expectedRevision: 2,
          snapshot: { ...snapshot, edges: [...snapshot.edges, { ...snapshot.edges[0], id: 'bad' }] },
        }),
      /không hợp lệ/,
    );
    store.close();
    store = new WorkspaceStore(path.join(directory, 'data'));
    trials = new TrialStore(store);
    assert.deepEqual(trials.list(w.id).canvas, { revision: 2, snapshot });
    assert.equal(store.draft(doc.id)?.content, 'Unsaved original document');
    assert.equal(store.db.prepare('PRAGMA user_version').get()!.user_version, 5);
    assert.equal(store.db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok');
    assert.equal(fs.readFileSync(path.join(root, 'rules.md'), 'utf8'), '\uFEFFKeep\r\n');
    trials.saveCanvas(w.id, { expectedRevision: 2, snapshot });
    assert.equal(store.db.prepare('SELECT value FROM state WHERE key=?').get(key + ':legacy:v1')!.value, old);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
test('text graph storage: unknown parameters and credentials are excluded and unsupported snapshots stay intact', () => {
  const g = graph(),
    n = g.nodes[0];
  (n.params as any).apiKey = 'must-not-store';
  (n.params as any).future = { nested: true };
  const clean = validateGraph(g);
  assert.doesNotMatch(JSON.stringify(clean), /must-not-store|future|apiKey/);
  for (const raw of [
    { ...g, version: 3 },
    { ...g, viewport: { x: 0, y: 0, zoom: NaN } },
    { ...g, nodes: [{ ...n, params: { source: { documentId: '', revisionId: '', text: 7 } } }] },
  ])
    assert.throws(() => validateGraph(raw));
});
