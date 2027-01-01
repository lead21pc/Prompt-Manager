import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore } from '../backend/workspace';
import { TrialStore } from '../backend/trial';
import { SURFACES } from '../src/trial-types';
import type { CanvasSnapshot, PrepareTrial } from '../src/trial-types';

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-remake-m3-')),
    root = path.join(directory, 'files'),
    metadata = path.join(directory, 'data');
  fs.mkdirSync(root);
  const file = path.join(root, 'AGENTS.md'),
    original = '\uFEFF# Rules\r\nKeep all context.\r\nOld rule.\r\n';
  fs.writeFileSync(file, original);
  let store = new WorkspaceStore(metadata);
  const w = store.register(root),
    doc = store.scan(w.id).documents[0];
  let trial = new TrialStore(store);
  const configValue = {
    name: 'CLI configuration',
    kind: 'agents',
    route: 'cli',
    provider: 'codex',
    model: 'fixture-model',
    effort: '',
    target: '',
    sampleWorkspaceId: w.id,
  };
  const config = trial.config(w.id, { expectedRevision: 0, value: configValue });
  const scenario = trial.scenario(w.id, {
    expectedRevision: 0,
    value: { name: 'Safe edit', task: 'Change a heading.', expected: 'Keep unrelated content.' },
  });
  const left = { kind: 'current' as const, documentId: doc.id },
    right = { kind: 'text' as const, text: '# Rules\nKeep all context.\nNew rule.\n' };
  const diff = store.compare(left, right);
  const input: PrepareTrial = {
    name: 'Trial 1',
    confirmed: true,
    configId: config.id,
    configRevision: 1,
    scenarioId: scenario.id,
    scenarioRevision: 1,
    left,
    right,
    leftHash: diff.left.contentHash,
    rightHash: diff.right.contentHash,
  };
  return {
    directory,
    root,
    metadata,
    w,
    doc,
    file,
    original,
    config,
    scenario,
    configValue,
    input,
    get store() {
      return store;
    },
    get trial() {
      return trial;
    },
    restart() {
      store.close();
      store = new WorkspaceStore(metadata);
      trial = new TrialStore(store);
    },
    cleanup() {
      store.close();
      fs.rmSync(directory, { recursive: true, force: true });
    },
  };
}
const snapshot = (): CanvasSnapshot => ({
  version: 1,
  nodes: [
    { id: 'config', position: { x: 313, y: 217 }, width: 650, height: 420 },
    { id: 'trial', position: { x: 1000, y: -120 }, width: 720 },
  ],
  active: ['config', 'trial'],
  placement: Object.fromEntries(
    SURFACES.map(id => [id, id === 'trial' ? 'docked' : 'floating']),
  ) as CanvasSnapshot['placement'],
  reading: 'left',
  viewport: { x: 120, y: -100, zoom: 0.7 },
  comparison: {
    candidates: [],
    left: { documentId: '', revisionId: '', text: 'Complete A' },
    right: { documentId: '', revisionId: '', text: 'Complete B' },
    run: 100,
  },
  configId: '',
  scenarioId: '',
  manifestId: '',
});

test('remake M3: durable configuration, scenario, full-source manifest and canvas survive SQLite restart without touching legacy data', () => {
  const f = fixture();
  try {
    f.store.saveDraft(f.doc.id, 'Unwritten draft', f.store.open(f.doc.id).hash);
    const oldState = f.store.db.prepare("SELECT value FROM state WHERE key='activeWorkspace'").get();
    const manifest = f.trial.prepare(f.w.id, f.input),
      canvas = snapshot();
    canvas.configId = f.config.id;
    canvas.scenarioId = f.scenario.id;
    canvas.manifestId = manifest.id;
    f.trial.saveCanvas(f.w.id, { expectedRevision: 0, snapshot: canvas });
    f.restart();
    const loaded = f.trial.list(f.w.id);
    assert.deepEqual(loaded.configs, [f.config]);
    assert.deepEqual(loaded.scenarios, [f.scenario]);
    assert.deepEqual(loaded.manifests, [manifest]);
    assert.deepEqual(loaded.canvas, {
      revision: 1,
      snapshot: { ...canvas, comparison: { ...canvas.comparison, run: 0 } },
    });
    assert.equal(manifest.left.content, f.original.slice(1));
    assert.equal(manifest.right.content, f.input.right.kind === 'text' ? f.input.right.text : '');
    assert.equal(manifest.left.workspaceId, f.w.id);
    assert.equal(manifest.right.workspaceId, null);
    assert.equal(manifest.execution, null);
    assert.equal(manifest.status, 'prepared');
    assert.equal(f.store.draft(f.doc.id)?.content, 'Unwritten draft');
    assert.deepEqual(f.store.db.prepare("SELECT value FROM state WHERE key='activeWorkspace'").get(), oldState);
    assert.equal(f.store.db.prepare('PRAGMA user_version').get()!.user_version, 5);
    assert.equal(f.store.db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok');
    assert.equal(fs.readFileSync(f.file, 'utf8'), f.original);
  } finally {
    f.cleanup();
  }
});
test('remake M3: manifests are immutable copies and revision sources stay pinned after external edits', () => {
  const f = fixture();
  try {
    const revision = f.store.open(f.doc.id).revisions[0],
      source = { kind: 'revision' as const, revisionId: revision.id };
    const manifest = f.trial.prepare(f.w.id, { ...f.input, left: source });
    f.trial.config(f.w.id, {
      id: f.config.id,
      expectedRevision: 1,
      value: { ...f.configValue, name: 'Changed config' },
    });
    f.trial.scenario(f.w.id, {
      id: f.scenario.id,
      expectedRevision: 1,
      value: { ...f.scenario, task: 'Changed task' },
    });
    fs.writeFileSync(f.file, 'Externally changed');
    f.store.scan(f.w.id);
    f.restart();
    assert.deepEqual(f.trial.list(f.w.id).manifests[0], manifest);
    assert.equal(manifest.left.provenance.revisionId, revision.id);
    assert.equal(f.trial.list(f.w.id).configs[0].revision, 2);
    assert.equal(fs.readFileSync(f.file, 'utf8'), 'Externally changed');
  } finally {
    f.cleanup();
  }
});
test('remake M3: stale CURRENT, pasted hashes, configuration and scenario revisions cannot create a manifest', () => {
  const f = fixture();
  try {
    for (const patch of [{ confirmed: false }, { rightHash: 'bad' }, { configRevision: 2 }, { scenarioRevision: 2 }])
      assert.throws(() => f.trial.prepare(f.w.id, { ...f.input, ...patch }), /xác nhận|đổi/);
    fs.writeFileSync(f.file, 'Changed after compare');
    assert.throws(() => f.trial.prepare(f.w.id, f.input), /Nguồn A\/B đã đổi/);
    assert.equal(f.trial.list(f.w.id).manifests.length, 0);
  } finally {
    f.cleanup();
  }
});
test('remake M3: compare-and-swap rejects stale writes and isolates records across workspaces', () => {
  const f = fixture();
  try {
    const root2 = path.join(f.directory, 'other');
    fs.mkdirSync(root2);
    const w2 = f.store.register(root2, false);
    assert.equal(f.trial.list(w2.id).configs.length, 0);
    assert.throws(
      () => f.trial.config(w2.id, { id: f.config.id, expectedRevision: 1, value: f.configValue }),
      /workspace này/,
    );
    f.trial.config(f.w.id, { id: f.config.id, expectedRevision: 1, value: { ...f.configValue, name: 'Newer' } });
    assert.throws(
      () => f.trial.config(f.w.id, { id: f.config.id, expectedRevision: 1, value: f.configValue }),
      /đã đổi/,
    );
    f.trial.saveCanvas(f.w.id, { expectedRevision: 0, snapshot: snapshot() });
    assert.throws(() => f.trial.saveCanvas(f.w.id, { expectedRevision: 0, snapshot: snapshot() }), /đã đổi/);
    assert.equal(f.trial.list(f.w.id).configs[0].name, 'Newer');
    assert.equal(f.trial.list(w2.id).canvas, null);
  } finally {
    f.cleanup();
  }
});
test('remake M3: routes preserve evidence meaning and saved provider references exclude credentials', () => {
  const f = fixture();
  try {
    for (const [kind, route, placement, evidence] of [
      ['agents', 'api', 'api-instructions', 'api-response-comparison'],
      ['ci', 'browser-external', 'instruction-field', 'browser-external'],
      ['prompt', 'browser-internal', 'user-message', 'browser-internal'],
    ] as const) {
      const config = f.trial.config(f.w.id, {
        expectedRevision: 0,
        value: { ...f.configValue, kind, route, target: 'chatgpt', apiKey: 'secret-never-store', extra: 'untrusted' },
      });
      const manifest = f.trial.prepare(f.w.id, { ...f.input, configId: config.id });
      assert.equal(manifest.inputPlacement, placement);
      assert.equal(manifest.evidenceKind, evidence);
      assert.doesNotMatch(JSON.stringify(manifest), /secret-never-store|untrusted/);
    }
    for (const [kind, route] of [
      ['ci', 'cli'],
      ['prompt', 'api'],
      ['agents', 'browser-internal'],
    ])
      assert.throws(
        () => f.trial.config(f.w.id, { expectedRevision: 0, value: { ...f.configValue, kind, route } }),
        /không phù hợp/,
      );
  } finally {
    f.cleanup();
  }
});
test('remake M3: malformed stored values are reported and cannot be overwritten as missing data', () => {
  const f = fixture();
  try {
    const key = `studio:m3:${f.w.id}:canvas`;
    for (const raw of ['{broken', 'null', '[]', '{}', '{"revision":1,"snapshot":{"version":99}}']) {
      f.store.db.prepare('INSERT OR REPLACE INTO state(key,value) VALUES (?,?)').run(key, raw);
      assert.throws(() => f.trial.list(f.w.id));
      assert.throws(() => f.trial.saveCanvas(f.w.id, { expectedRevision: 0, snapshot: snapshot() }));
      assert.equal(f.store.db.prepare('SELECT value FROM state WHERE key=?').get(key)!.value, raw);
    }
    const configKey = `studio:m3:${f.w.id}:config:${f.config.id}`;
    f.store.db.prepare('DELETE FROM state WHERE key=?').run(key);
    f.store.db
      .prepare('UPDATE state SET value=? WHERE key=?')
      .run(JSON.stringify({ ...f.config, kind: 'bad' }), configKey);
    assert.throws(() => f.trial.config(f.w.id, { id: f.config.id, expectedRevision: 1, value: f.configValue }));
    assert.match(String(f.store.db.prepare('SELECT value FROM state WHERE key=?').get(configKey)!.value), /"bad"/);
  } finally {
    f.cleanup();
  }
});
test('remake M3: a failed transaction preserves existing records and rolls back cleanly', () => {
  const f = fixture();
  try {
    f.store.db.exec(
      "CREATE TRIGGER fail_m3 BEFORE UPDATE ON state WHEN NEW.key LIKE 'studio:m3:%' BEGIN SELECT RAISE(ABORT,'fixture write failure'); END",
    );
    assert.throws(
      () =>
        f.trial.config(f.w.id, {
          id: f.config.id,
          expectedRevision: 1,
          value: { ...f.configValue, name: 'Lost write' },
        }),
      /fixture write failure/,
    );
    assert.deepEqual(f.trial.list(f.w.id).configs, [f.config]);
    f.store.db.exec('DROP TRIGGER fail_m3');
    assert.equal(f.trial.config(f.w.id, { id: f.config.id, expectedRevision: 1, value: f.configValue }).revision, 2);
  } finally {
    f.cleanup();
  }
});
test('remake M3: damaged manifest fields fail the read without deleting immutable records', () => {
  const f = fixture();
  try {
    const manifest = f.trial.prepare(f.w.id, f.input),
      key = `studio:m3:${f.w.id}:manifest:${manifest.id}`;
    const invalid = { ...manifest, left: { ...manifest.left, content: null } };
    f.store.db.prepare('UPDATE state SET value=? WHERE key=?').run(JSON.stringify(invalid), key);
    assert.throws(() => f.trial.list(f.w.id), /không hợp lệ/);
    assert.deepEqual(
      JSON.parse(String(f.store.db.prepare('SELECT value FROM state WHERE key=?').get(key)!.value)),
      invalid,
    );
  } finally {
    f.cleanup();
  }
});
