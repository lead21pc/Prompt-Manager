import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore } from '../backend/workspace';
import { VersionStore } from '../backend/versions';
import { InstallationStore } from '../backend/installations';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m4-')),
    root = path.join(dir, 'source'),
    installed = path.join(dir, 'installed');
  fs.mkdirSync(root);
  fs.mkdirSync(installed);
  const bytes = '\uFEFF# Rules\r\nKeep this rule.\r\n',
    source = path.join(root, 'AGENTS.md'),
    target = path.join(installed, 'AGENTS.md'),
    config = path.join(installed, 'config.toml');
  fs.writeFileSync(source, bytes);
  fs.writeFileSync(target, bytes);
  fs.writeFileSync(config, 'api_key = "fixture-secret"\r\n');
  const data = path.join(dir, 'data');
  let store = new WorkspaceStore(data);
  const workspace = store.register(root),
    doc = store.scan(workspace.id).documents[0];
  const version = new VersionStore(store).register({
    workspaceId: workspace.id,
    target: 'agents-md#M4',
    status: 'active',
    suggestParents: false,
    items: [{ documentId: doc.id, expectedHash: doc.currentHash, label: 'v1.0', kind: 'major' }],
  })[0];
  const input = { name: 'Installed project', versionId: version.id, instructionPath: target, configPaths: [config] };
  return {
    dir,
    root,
    source,
    target,
    config,
    bytes,
    data,
    workspace,
    doc,
    version,
    input,
    get store() {
      return store;
    },
    get installations() {
      return new InstallationStore(store);
    },
    restart() {
      store.close();
      store = new WorkspaceStore(data);
    },
    close() {
      store.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

test('M4: fresh byte comparison, BOM/CRLF, multiple locations, known versions and immutable trace survive restart and unlink', () => {
  const f = fixture();
  try {
    const a = f.installations.create(f.workspace.id, f.input),
      b = f.installations.create(f.workspace.id, {
        ...f.input,
        name: 'Second location',
        instructionPath: path.join(f.dir, 'not-installed.md'),
      });
    assert.equal(f.installations.list(f.workspace.id).traces.length, 0, 'linking is not an observation');
    const first = f.installations.trace(f.workspace.id, a.id);
    assert.equal(first.status, 'same');
    assert.equal(first.instruction.hash, f.version.contentHash);
    assert.equal(first.configs[0].status, 'observed');
    assert.deepEqual(
      first.matchingVersions.map(v => v.id),
      [f.version.id],
    );
    f.store.saveDraft(f.doc.id, 'Unsaved instructions', f.doc.currentHash);
    assert.equal(f.installations.trace(f.workspace.id, a.id).status, 'same', 'drafts never become installed bytes');
    fs.writeFileSync(f.target, f.bytes.replace(/\r\n/g, '\n'));
    assert.equal(
      f.installations.trace(f.workspace.id, a.id).status,
      'changed',
      'line endings are part of the byte identity',
    );
    fs.writeFileSync(f.source, '# Second version\n');
    const opened = f.store.open(f.doc.id);
    const v2 = new VersionStore(f.store)
      .register({
        workspaceId: f.workspace.id,
        target: f.version.target,
        status: 'experiment',
        suggestParents: false,
        items: [{ documentId: f.doc.id, expectedHash: opened.hash, label: 'v2.0', kind: 'major' }],
      })
      .at(-1)!;
    fs.writeFileSync(f.target, '# Second version\n');
    fs.writeFileSync(f.config, 'different-secret');
    const moved = f.installations.trace(f.workspace.id, a.id);
    assert.equal(moved.status, 'changed');
    assert.deepEqual(
      moved.matchingVersions.map(v => v.id),
      [v2.id],
    );
    assert.notEqual(moved.configs[0].hash, first.configs[0].hash);
    assert.equal(f.installations.trace(f.workspace.id, b.id).status, 'missing');
    const before = f.installations.list(f.workspace.id);
    f.restart();
    assert.deepEqual(f.installations.list(f.workspace.id), before);
    f.installations.remove(f.workspace.id, a.id);
    assert.deepEqual(f.installations.list(f.workspace.id).traces, before.traces);
    assert.throws(
      () => new VersionStore(f.store).remove(f.workspace.id, f.version.id),
      /còn liên kết cài đặt hoặc trace/,
    );
    assert.throws(() => f.installations.trace(f.workspace.id, a.id), /không tồn tại/);
    assert.equal(
      f.installations.list(f.workspace.id).traces.find(t => t.id === first.id)!.instruction.hash,
      f.version.contentHash,
    );
    assert.equal(fs.readFileSync(f.target, 'utf8'), '# Second version\n');
    assert.equal(fs.readFileSync(f.config, 'utf8'), 'different-secret');
    const raw = JSON.stringify(f.store.db.prepare("SELECT value FROM state WHERE key LIKE 'studio:m4:%'").all());
    assert.ok(!raw.includes('fixture-secret') && !raw.includes('different-secret'));
    assert.equal(f.store.db.prepare('PRAGMA user_version').get()!.user_version, 5);
  } finally {
    f.close();
  }
});

test('M4: workspace isolation, invalid paths, snapshot failure, blocked metadata/directories/large files and encoding errors', () => {
  const f = fixture();
  try {
    const otherRoot = path.join(f.dir, 'other');
    fs.mkdirSync(otherRoot);
    const other = f.store.register(otherRoot);
    assert.throws(() => f.installations.create(other.id, f.input), /Phiên bản không tồn tại/);
    for (const instructionPath of ['', 'relative/AGENTS.md', 'C:\\a\nAGENTS.md'])
      assert.throws(() => f.installations.create(f.workspace.id, { ...f.input, instructionPath }));
    assert.throws(() => f.installations.create(f.workspace.id, { ...f.input, configPaths: [f.config, f.config] }));
    assert.throws(() => f.installations.create(f.workspace.id, { ...f.input, configPaths: [f.target] }));
    const a = f.installations.create(f.workspace.id, f.input);
    assert.deepEqual(f.installations.list(other.id), { installations: [], traces: [] });
    assert.throws(() => f.installations.trace(other.id, a.id), /không tồn tại/);
    assert.throws(() => f.installations.remove(other.id, a.id), /không tồn tại/);
    fs.writeFileSync(f.target, Buffer.from([0xff, 0xfe]));
    assert.equal(f.installations.trace(f.workspace.id, a.id).status, 'unreadable');
    fs.unlinkSync(f.target);
    fs.mkdirSync(f.target);
    assert.equal(f.installations.trace(f.workspace.id, a.id).status, 'blocked');
    fs.rmdirSync(f.target);
    fs.writeFileSync(f.target, Buffer.alloc(8 * 1024 * 1024 + 1));
    assert.equal(f.installations.trace(f.workspace.id, a.id).status, 'blocked');
    fs.unlinkSync(f.config);
    assert.equal(f.installations.trace(f.workspace.id, a.id).configs[0].status, 'missing');
    const meta = f.installations.create(f.workspace.id, {
      ...f.input,
      instructionPath: path.join(f.data, 'workspace.sqlite'),
    });
    assert.equal(f.installations.trace(f.workspace.id, meta.id).status, 'blocked');
    const junction = path.join(f.dir, 'linked');
    fs.symlinkSync(path.dirname(f.target), junction, 'junction');
    const link = f.installations.create(f.workspace.id, {
      ...f.input,
      instructionPath: path.join(junction, 'AGENTS.md'),
    });
    assert.equal(f.installations.trace(f.workspace.id, link.id).status, 'blocked');
    fs.unlinkSync(junction);
    const snapshot = path.join(f.store.snapshots, f.version.contentHash);
    fs.chmodSync(snapshot, 0o600);
    fs.writeFileSync(snapshot, 'broken');
    assert.throws(() => f.installations.create(f.workspace.id, f.input), /Snapshot|snapshot/);
  } finally {
    f.close();
  }
});

test('M4: corrupt records are preserved and SQLite failures do not report a saved trace', () => {
  const f = fixture();
  try {
    const a = f.installations.create(f.workspace.id, f.input),
      key = `studio:m4:${f.workspace.id}:installation:${a.id}`;
    f.store.db.exec(
      "CREATE TRIGGER reject_m4 BEFORE INSERT ON state WHEN NEW.key LIKE 'studio:m4:%:trace:%' BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END",
    );
    assert.throws(() => f.installations.trace(f.workspace.id, a.id), /fixture write failure/);
    assert.equal(f.installations.list(f.workspace.id).traces.length, 0);
    f.store.db.exec('DROP TRIGGER reject_m4');
    const trace = f.installations.trace(f.workspace.id, a.id),
      traceKey = `studio:m4:${f.workspace.id}:trace:${trace.id}`;
    f.store.db
      .prepare('UPDATE state SET value=? WHERE key=?')
      .run(JSON.stringify({ ...trace, status: 'changed' }), traceKey);
    assert.throws(() => f.installations.list(f.workspace.id), /liên kết cài đặt hỏng/);
    f.store.db.prepare('UPDATE state SET value=? WHERE key=?').run(JSON.stringify(trace), traceKey);
    f.store.db.prepare('UPDATE state SET value=? WHERE key=?').run('{broken', key);
    assert.throws(() => f.installations.list(f.workspace.id), /liên kết cài đặt hỏng/);
    assert.throws(() => f.installations.create(f.workspace.id, f.input), /liên kết cài đặt hỏng/);
    assert.equal(f.store.db.prepare('SELECT value FROM state WHERE key=?').get(key)!.value, '{broken');
  } finally {
    f.close();
  }
});

test('M4: path metadata without a device ID still permits stable installation and configuration observations', t => {
  const f = fixture();
  try {
    const binding = f.installations.create(f.workspace.id, f.input),
      stat = fs.statSync;
    t.mock.method(fs, 'statSync', (...args: Parameters<typeof fs.statSync>) => {
      const result = stat(...args);
      return args[0] === f.target || args[0] === f.config ? Object.assign(Object.create(result), { dev: 0 }) : result;
    });
    const trace = f.installations.trace(f.workspace.id, binding.id);
    assert.equal(trace.status, 'same');
    assert.equal(trace.instruction.hash, f.version.contentHash);
    assert.equal(trace.configs[0].status, 'observed');
  } finally {
    t.mock.restoreAll();
    f.close();
  }
});

test('M4: replacing a path during its read cannot produce an observed file even when replacement bytes match', t => {
  const f = fixture();
  try {
    const binding = f.installations.create(f.workspace.id, f.input),
      read = fs.readSync;
    let replaced = false;
    t.mock.method(fs, 'readSync', (...args: Parameters<typeof fs.readSync>) => {
      const count = read(...args);
      if (count && !replaced) {
        fs.renameSync(f.target, f.target + '.reading');
        fs.writeFileSync(f.target, f.bytes);
        replaced = true;
      }
      return count;
    });
    const trace = f.installations.trace(f.workspace.id, binding.id);
    assert.equal(replaced, true);
    assert.equal(trace.status, 'unreadable');
    assert.equal(trace.instruction.hash, null);
    assert.deepEqual(trace.matchingVersions, []);
    assert.equal(fs.readFileSync(f.target, 'utf8'), f.bytes);
  } finally {
    t.mock.restoreAll();
    f.close();
  }
});
