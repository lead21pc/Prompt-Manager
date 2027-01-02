import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportDocument } from '../backend/export';
import { FRAME_POLICY, PluginStore } from '../backend/plugins';
import { WorkspaceError, WorkspaceStore } from '../backend/workspace';
import { live, manifestProblem, safeExportPath } from '../src/plugin-types';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-plugins-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));
const sample = path.join(process.cwd(), 'plugins', 'outline-check');
const refused = (work: () => unknown, pattern: RegExp, status?: number) =>
  assert.throws(
    work,
    (e: any) => e instanceof WorkspaceError && pattern.test(e.message) && (!status || e.status === status),
  );
const base = {
  id: 'mine',
  name: 'Mine',
  version: '1.0.0',
  entry: 'index.html',
  permissions: ['file.read'],
  contributes: { panel: { title: 'Mine' } },
};

test('a manifest names its id, version, entry, the permissions it asks for and where it shows; preview, check and export need the open file', () => {
  assert.equal(manifestProblem(base), undefined);
  assert.equal(manifestProblem(JSON.parse(fs.readFileSync(path.join(sample, 'plugin.json'), 'utf8'))), undefined);
  const english = (m: any) => manifestProblem({ ...base, ...m })?.[1];
  assert.match(english({ id: 'Bad Id' })!, /lowercase/);
  assert.match(english({ version: '1.0' })!, /1\.0\.0/);
  assert.match(english({ entry: '../x.html' })!, /\.html file next to plugin\.json/);
  assert.match(english({ permissions: ['network'] })!, /does not exist/);
  assert.match(english({ contributes: {} })!, /at least one place/);
  assert.match(english({ contributes: { menu: { title: 'x' } } })!, /does not exist/);
  assert.match(english({ permissions: [], contributes: { check: { title: 'x' } } })!, /need file\.read/);
  assert.match(
    english({ contributes: { export: { title: 'x', path: '.git/hooks/pre-commit.md' } } })!,
    /no hidden folder/,
  );
  // Exported files stay out of hidden folders, above the chosen folder, and away from file types that run.
  for (const bad of [
    '.git/hooks/a.md',
    '../a.md',
    'a/../b.md',
    'a.sh',
    'tasks.json',
    '/abs.md',
    'a/.vscode/x.md',
    'con /x.md',
    'con.md',
    'notes/NUL.txt',
    'lpt1/x.md',
  ])
    assert.equal(safeExportPath(bad), false, bad);
  for (const good of ['outline/{name}.md', 'notes.txt', 'rules/x.mdc', 'console.md'])
    assert.equal(safeExportPath(good), true, good);
});

test('plugins: installed off with nothing allowed, each permission given on its own, a changed plugin asked for again with its old data gone, data kept to 1 MB, a half-written folder skipped', () => {
  const store = new PluginStore(directory);
  const p = store.install(sample);
  assert.deepEqual([p.manifest.id, p.enabled, p.granted, p.hash.length], ['outline-check', false, [], 64]);
  assert.equal(live(p, 'panel'), false);
  assert.match(store.source('outline-check').entry, /pm\.handle\('check'/);
  refused(() => store.frame('outline-check'), /tắt/, 403);
  refused(() => store.data('outline-check'), /tắt/, 403);
  refused(() => store.patch('outline-check', { granted: ['ai'] }), /không xin quyền/);
  let on = store.patch('outline-check', { enabled: true });
  assert.equal(live(on, 'panel'), true);
  assert.equal(live(on, 'check'), false, 'a check receives the open file, so it waits for file.read');
  refused(() => store.data('outline-check'), /chưa được cho quyền/, 403);
  on = store.patch('outline-check', { granted: ['storage', 'file.read'] });
  assert.deepEqual(on.granted, ['file.read', 'storage']);
  assert.equal(live(on, 'check'), true);
  refused(() => store.setData('outline-check', '__proto__', { x: 1 }), /Khóa dữ liệu/);
  store.setData('outline-check', 'longest', 120);
  assert.deepEqual(store.data('outline-check'), { longest: 120 });
  refused(() => store.setData('outline-check', 'big', 'x'.repeat(1024 * 1024)), /1 MB/, 413);
  assert.deepEqual(store.data('outline-check'), { longest: 120 });
  const page = store.frame('outline-check');
  assert.match(page, /^<!doctype html><meta charset="utf-8"><script>\(\(\) => \{/);
  assert.match(page, /window\.pm = Object\.freeze/);
  assert.match(page, /Sample plugin for Capability-PromptManager/);
  assert.match(FRAME_POLICY, /^sandbox allow-scripts; default-src 'none';/);
  assert.doesNotMatch(FRAME_POLICY, /allow-same-origin|connect-src/);

  // The same files again change nothing; changed files come back off, with nothing allowed and no data: another plugin may have taken the id.
  assert.equal(store.install(sample).enabled, true);
  const copy = path.join(directory, 'copy');
  fs.cpSync(sample, copy, { recursive: true });
  fs.appendFileSync(path.join(copy, 'index.html'), '\n<!-- changed -->\n');
  const changed = store.install(copy);
  assert.deepEqual([changed.enabled, changed.granted], [false, []]);
  store.patch('outline-check', { enabled: true, granted: ['storage'] });
  assert.deepEqual(store.data('outline-check'), {});
  // An update stopped after the state but before plugin.json: the list skips it, and adding it again repairs it.
  fs.rmSync(path.join(store.root, 'outline-check', 'plugin.json'));
  assert.deepEqual(store.list(), []);
  assert.equal(store.install(sample).manifest.id, 'outline-check');
  assert.equal(store.list().length, 1);

  const folder = (name: string, files: Record<string, string>) => {
    const at = path.join(directory, name);
    fs.mkdirSync(at);
    for (const [f, t] of Object.entries(files)) fs.writeFileSync(path.join(at, f), t);
    return at;
  };
  refused(() => store.install('relative'), /tuyệt đối/);
  refused(() => store.install(folder('empty', {})), /thiếu plugin\.json/);
  refused(() => store.install(folder('nojson', { 'plugin.json': '{' })), /JSON hợp lệ/);
  refused(() => store.install(folder('noentry', { 'plugin.json': JSON.stringify(base) })), /thiếu index\.html/);
  refused(
    () => store.install(folder('large', { 'plugin.json': JSON.stringify(base), 'index.html': 'x'.repeat(600 * 1024) })),
    /lớn hơn 512 KB/,
  );
  const linked = folder('linked', { 'plugin.json': JSON.stringify(base) });
  fs.symlinkSync(path.join(sample, 'index.html'), path.join(linked, 'index.html'));
  refused(() => store.install(linked), /thiếu index\.html/);
  refused(() => store.frame('../outline-check'), /Không tìm thấy/, 404);

  assert.deepEqual(store.remove('outline-check'), { removed: 'outline-check' });
  assert.deepEqual(store.list(), []);
});

test('export: a plugin format is written at the path its manifest names, as a new file only', () => {
  const root = path.join(directory, 'rules'),
    target = path.join(directory, 'project');
  fs.mkdirSync(root);
  fs.mkdirSync(target);
  fs.writeFileSync(path.join(root, 'core.md'), '# Rules\n## Scope\n');
  const workspace = new WorkspaceStore(path.join(directory, 'data')),
    plugins = new PluginStore(path.join(directory, 'data'));
  const ws = workspace.register(root),
    doc = workspace.scan(ws.id).documents[0];
  plugins.install(sample);
  const body = {
    documentId: doc.id,
    folder: target,
    formats: [],
    name: 'core',
    description: '',
    plugins: [{ id: 'outline-check', content: '# Outline\r\n- Rules\n' }],
  };
  refused(() => exportDocument(workspace, body, plugins), /tắt/);
  plugins.patch('outline-check', { enabled: true });
  refused(() => exportDocument(workspace, body, plugins), /chưa được cho quyền/);
  plugins.patch('outline-check', { granted: ['file.read'] });
  assert.deepEqual(exportDocument(workspace, { ...body, dry: true }, plugins).files, [
    { format: 'plugin:outline-check', path: 'outline/core.md', status: 'new' },
  ]);
  assert.equal(exportDocument(workspace, body, plugins).files[0].status, 'written');
  assert.equal(fs.readFileSync(path.join(target, 'outline', 'core.md'), 'utf8'), '# Outline\n- Rules\n');
  assert.equal(
    exportDocument(workspace, { ...body, plugins: [{ id: 'outline-check', content: 'other' }] }, plugins).files[0]
      .status,
    'exists',
  );
  refused(() => exportDocument(workspace, { ...body, name: 'Bad Name' }, plugins), /chữ thường/);
  refused(
    () => exportDocument(workspace, { ...body, plugins: [{ id: 'outline-check', content: 5 }] }, plugins),
    /không hợp lệ/,
  );
  workspace.close?.();
});
