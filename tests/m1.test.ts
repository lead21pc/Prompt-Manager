import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { WorkspaceStore } from '../backend/workspace';
import { parseSource } from '../backend/document-parser';
import { documentDiff } from '../backend/document-diff';

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m1-'));
  const root = path.join(directory, 'Thư mục tài liệu');
  const metadata = path.join(directory, 'metadata');
  fs.mkdirSync(path.join(root, 'nested'), { recursive: true });
  const store = new WorkspaceStore(metadata);
  const workspace = store.register(root);
  return {
    directory,
    root,
    metadata,
    store,
    workspace,
    cleanup() {
      store.close();
      fs.rmSync(directory, { recursive: true, force: true });
    },
  };
}

test('M1 workspace: registry, nested Unicode paths, external add/delete/rename, stable separate identities', () => {
  const f = fixture();
  try {
    for (const name of ['a.txt', 'same.txt', 'nested/Tiếng Việt.md', 'config.yaml', 'other.yml', 'ignore.json'])
      fs.writeFileSync(path.join(f.root, name), 'same');
    const first = f.store.scan(f.workspace.id);
    assert.deepEqual(first.errors, []);
    assert.equal(first.documents.length, 5);
    const a = first.documents.find(d => d.relativePath === 'a.txt')!;
    assert.notEqual(a.id, first.documents.find(d => d.relativePath === 'same.txt')!.id);
    assert.equal(f.store.open(a.id).revisions.length, 1);
    assert.equal(f.store.register(f.root).id, f.workspace.id);
    fs.renameSync(path.join(f.root, 'a.txt'), path.join(f.root, 'renamed.txt'));
    fs.unlinkSync(path.join(f.root, 'same.txt'));
    fs.writeFileSync(path.join(f.root, 'added.md'), '# New');
    const next = f.store.scan(f.workspace.id);
    assert.equal(next.documents.find(d => d.relativePath === 'renamed.txt')?.id, a.id);
    assert.equal(next.documents.find(d => d.relativePath === 'same.txt')?.missing, 1);
    assert.ok(next.documents.some(d => d.relativePath === 'added.md'));
    const reopened = new WorkspaceStore(f.metadata);
    try {
      assert.equal(reopened.active(), f.workspace.id);
      assert.equal(reopened.open(a.id).document.relativePath, 'renamed.txt');
      assert.equal(reopened.revisions(a.id).length, 1);
    } finally {
      reopened.close();
    }
  } finally {
    f.cleanup();
  }
});

test('M1 filesystem: reject traversal, absolute path, alternate stream and junction escape', () => {
  const f = fixture();
  try {
    fs.writeFileSync(path.join(f.root, 'good.txt'), 'original');
    const doc = f.store.scan(f.workspace.id).documents[0];
    const outside = path.join(f.directory, 'outside');
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside');
    for (const invalid of ['../outside/secret.txt', path.join(outside, 'secret.txt'), 'good.txt:secret']) {
      f.store.db.prepare('UPDATE documents SET relativePath=? WHERE id=?').run(invalid, doc.id);
      assert.throws(() => f.store.open(doc.id), /ngoài|hợp lệ/);
    }
    fs.symlinkSync(outside, path.join(f.root, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
    f.store.db.prepare('UPDATE documents SET relativePath=? WHERE id=?').run(path.join('link', 'secret.txt'), doc.id);
    assert.throws(() => f.store.open(doc.id), /symlink/);
    assert.equal(
      f.store.scan(f.workspace.id).documents.filter(d => d.relativePath.includes('link') && !d.missing).length,
      0,
    );
    assert.equal(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8'), 'outside');
  } finally {
    f.cleanup();
  }
});

test('M1 file preservation: UTF-8/BOM/CRLF/LF unchanged bytes, changed save keeps format, immutable revisions', () => {
  const f = fixture();
  try {
    for (const [i, source] of [
      'Tiếng Việt\nline\n',
      '\uFEFFTiếng Việt\r\nline\r\n',
      'no final newline',
      'a\r\nb\nc',
    ].entries()) {
      const file = path.join(f.root, `${i}.txt`);
      fs.writeFileSync(file, source);
      const doc = f.store.scan(f.workspace.id).documents.find(d => d.relativePath === `${i}.txt`)!;
      const opened = f.store.open(doc.id),
        original = fs.readFileSync(file);
      const noEdit = f.store.save(doc.id, opened.content.replace(/\r\n/g, '\n'), opened.hash);
      assert.deepEqual(fs.readFileSync(file), original);
      assert.equal(noEdit.revisions.length, 1);
      if (opened.lineEnding === 'mixed') {
        assert.throws(() => f.store.save(doc.id, 'modified', opened.hash), /hỗn hợp/);
        continue;
      }
      const changed = f.store.save(doc.id, opened.content.replace(/\r\n/g, '\n') + '\nadded', opened.hash);
      assert.equal(changed.revisions.length, 2);
      const snapshot = f.store.revision(opened.revisions[0].id);
      assert.equal(snapshot.content, opened.content);
      assert.deepEqual(fs.readFileSync(path.join(f.store.snapshots, snapshot.revision.snapshotRef)), original);
      assert.equal(changed.bom, opened.bom);
      if (opened.lineEnding === 'CRLF') assert.equal(changed.lineEnding, 'CRLF');
      f.store.save(doc.id, changed.content, changed.hash);
      assert.equal(f.store.revisions(doc.id).length, 2);
    }
    fs.writeFileSync(path.join(f.root, 'unsupported.txt'), Buffer.from([0xff, 0xfe, 0x41, 0x00]));
    const unsupported = f.store.scan(f.workspace.id).documents.find(d => d.relativePath === 'unsupported.txt')!;
    assert.throws(() => f.store.open(unsupported.id), /encoding/);
  } finally {
    f.cleanup();
  }
});

test('M1 safe save: external edits conflict, unavailable snapshots block write, injected rename failure preserves original', t => {
  const f = fixture();
  try {
    const file = path.join(f.root, 'a.txt');
    fs.writeFileSync(file, 'first');
    const doc = f.store.scan(f.workspace.id).documents[0],
      opened = f.store.open(doc.id);
    fs.writeFileSync(file, 'external');
    assert.throws(() => f.store.save(doc.id, 'draft', opened.hash), /thay đổi bên ngoài/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'external');
    assert.equal(f.store.revisions(doc.id).length, 2);
    const fresh = f.store.open(doc.id);
    fs.renameSync(f.store.snapshots, `${f.store.snapshots}-hold`);
    fs.writeFileSync(f.store.snapshots, 'blocked');
    assert.throws(() => f.store.save(doc.id, 'draft', fresh.hash));
    assert.equal(fs.readFileSync(file, 'utf8'), 'external');
    fs.unlinkSync(f.store.snapshots);
    fs.renameSync(`${f.store.snapshots}-hold`, f.store.snapshots);
    const rename = t.mock.method(fs, 'renameSync', () => {
      throw new Error('SIMULATED DEPENDENCY: EACCES rename');
    });
    assert.throws(() => f.store.save(doc.id, 'draft', fresh.hash), /EACCES/);
    rename.mock.restore();
    assert.equal(fs.readFileSync(file, 'utf8'), 'external');
    assert.equal(fs.readdirSync(f.root).filter(n => n.endsWith('.tmp')).length, 0);
    assert.equal(f.store.revisions(doc.id).length, 2);
  } finally {
    t.mock.restoreAll();
    f.cleanup();
  }
});

test('M1 recovery: SQLite rollback and file-written/metadata-failed discrepancy repaired on reopen', () => {
  const f = fixture();
  try {
    const file = path.join(f.root, 'a.txt');
    fs.writeFileSync(file, 'before');
    const doc = f.store.scan(f.workspace.id).documents[0],
      opened = f.store.open(doc.id);
    assert.throws(
      () =>
        f.store.transaction(() => {
          f.store.db.prepare("INSERT INTO state VALUES ('rollback-fixture', 'value')").run();
          throw new Error('rollback');
        }),
      /rollback/,
    );
    assert.equal(f.store.db.prepare("SELECT * FROM state WHERE key='rollback-fixture'").get(), undefined);
    f.store.db.exec(
      "CREATE TRIGGER reject_revision BEFORE INSERT ON revisions BEGIN SELECT RAISE(ABORT, 'fixture metadata failure'); END;",
    );
    assert.throws(() => f.store.save(doc.id, 'after', opened.hash), /File đã ghi nhưng metadata/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'after');
    assert.equal(f.store.document(doc.id).currentHash, opened.hash);
    assert.equal(f.store.revisions(doc.id).length, 1);
    f.store.db.exec('DROP TRIGGER reject_revision');
    const reopened = new WorkspaceStore(f.metadata);
    try {
      reopened.scan(f.workspace.id);
      assert.equal(reopened.open(doc.id).content, 'after');
      assert.equal(reopened.revisions(doc.id).length, 2);
      assert.equal(reopened.revision(opened.revisions[0].id).content, 'before');
    } finally {
      reopened.close();
    }
  } finally {
    f.cleanup();
  }
});

test('M1 SQLite: schema version, newer schema refusal, corruption/unreadable database preserve corpus', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-schema-'));
  try {
    const root = path.join(directory, 'corpus');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'a.txt'), 'owned by user');
    const data = path.join(directory, 'metadata');
    const store = new WorkspaceStore(data);
    assert.equal((store.db.prepare('PRAGMA user_version').get() as any).user_version, 5);
    store.db.exec('PRAGMA user_version = 9');
    store.close();
    assert.throws(() => new WorkspaceStore(data), /Schema mới hơn/);
    const db = new DatabaseSync(path.join(data, 'workspace.sqlite'));
    assert.equal((db.prepare('PRAGMA user_version').get() as any).user_version, 9);
    db.close();
    fs.writeFileSync(path.join(data, 'workspace.sqlite'), '{corrupt');
    assert.throws(() => new WorkspaceStore(data));
    assert.equal(fs.readFileSync(path.join(data, 'workspace.sqlite'), 'utf8'), '{corrupt');
    fs.unlinkSync(path.join(data, 'workspace.sqlite'));
    fs.mkdirSync(path.join(data, 'workspace.sqlite'));
    assert.throws(() => new WorkspaceStore(data));
    assert.equal(fs.readFileSync(path.join(root, 'a.txt'), 'utf8'), 'owned by user');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('M1 initial schema failure rolls back without resetting pre-existing SQLite data', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-schema-rollback-'));
  try {
    const file = path.join(directory, 'workspace.sqlite');
    const original = new DatabaseSync(file);
    original.exec("CREATE TABLE documents (sentinel TEXT); INSERT INTO documents VALUES ('preserve');");
    original.close();
    assert.throws(() => new WorkspaceStore(directory), /already exists/);
    const check = new DatabaseSync(file);
    try {
      assert.equal((check.prepare('PRAGMA user_version').get() as any).user_version, 0);
      assert.equal(check.prepare("SELECT name FROM sqlite_master WHERE name='workspaces'").get(), undefined);
      assert.equal((check.prepare('SELECT sentinel FROM documents').get() as any).sentinel, 'preserve');
    } finally {
      check.close();
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('M1 SIMULATED DEPENDENCY: permission/read failure is reported; incomplete scan never marks unreadable files deleted', t => {
  const f = fixture();
  try {
    const file = path.join(f.root, 'a.txt');
    fs.writeFileSync(file, 'preserved');
    const doc = f.store.scan(f.workspace.id).documents[0];
    const read = fs.readFileSync;
    const mock = t.mock.method(fs, 'readFileSync', ((target: any, ...args: any[]) => {
      if (target === file) throw new Error('SIMULATED DEPENDENCY: EACCES read');
      return (read as any)(target, ...args);
    }) as any);
    const failed = f.store.scan(f.workspace.id);
    assert.match(failed.errors[0], /EACCES/);
    assert.equal(failed.documents[0].missing, 0);
    assert.throws(() => f.store.open(doc.id), /EACCES/);
    mock.mock.restore();
    const opened = f.store.open(doc.id);
    const sync = fs.fsyncSync;
    const race = t.mock.method(fs, 'fsyncSync', fd => {
      sync(fd);
      fs.writeFileSync(file, 'external during save');
    });
    assert.throws(() => f.store.save(doc.id, 'draft', opened.hash), /thay đổi trong khi lưu/);
    race.mock.restore();
    assert.equal(fs.readFileSync(file, 'utf8'), 'external during save');
    assert.equal(f.store.revision(opened.revisions[0].id).content, 'preserved');
  } finally {
    t.mock.restoreAll();
    f.cleanup();
  }
});

test('M1 parsers/search: hierarchy, fences, YAML paths/values/ranges, invalid YAML raw editing, deterministic unique Unicode hits', () => {
  const md = parseSource('# Parent\n## Child\n```md\n# Fake\n```\n~~~\n# Also fake\n~~~\n# Next', 'markdown');
  assert.deepEqual(
    md.entries.map(e => [e.title, e.line, e.parent]),
    [
      ['Parent', 1, undefined],
      ['Child', 2, 0],
      ['Next', 9, undefined],
    ],
  );
  assert.equal(md.entries[0].endLine, 8);
  assert.deepEqual(
    parseSource('> # Quote heading\n\n    indented code\n---', 'markdown').entries.map(e => e.title),
    ['Quote heading'],
  );
  assert.equal(parseSource('Multiline\nheading\n===', 'markdown').entries[0].title, 'Multiline\nheading');
  const yaml = parseSource('server:\n  port: 123\n  list:\n    - Việt Nam', 'yaml');
  assert.ok(yaml.entries.some(e => e.path === 'server.port' && e.title.includes('123') && e.line === 2));
  assert.ok(yaml.entries.some(e => e.path === 'server.list[0]'));
  assert.ok(parseSource('broken: [', 'yaml').error);
  const f = fixture();
  try {
    fs.writeFileSync(path.join(f.root, 'Việt Nam.md'), '# Việt Nam\nViệt Nam\nother');
    fs.writeFileSync(path.join(f.root, 'config.yaml'), 'server:\n  port: 123');
    fs.writeFileSync(path.join(f.root, 'broken.yaml'), 'broken: [');
    const scan = f.store.scan(f.workspace.id);
    const hits = f.store.search(f.workspace.id, 'Việt Nam').hits;
    assert.deepEqual(
      hits.map(h => h.line),
      [1, 2],
    );
    assert.equal(f.store.search(f.workspace.id, 'server.port').hits[0].line, 2);
    assert.equal(f.store.search(f.workspace.id, '123').hits.length, 1);
    assert.equal(f.store.search(f.workspace.id, 'config.yaml').hits.length, 1);
    assert.equal(f.store.search(f.workspace.id, 'broken').hits.length, 1);
    const bad = scan.documents.find(d => d.relativePath === 'broken.yaml')!,
      opened = f.store.open(bad.id);
    assert.ok(opened.parsed.error);
    const saved = f.store.save(bad.id, 'still: [invalid', opened.hash);
    assert.ok(saved.parsed.error);
    assert.ok(f.store.diff(opened.revisions[0].id, saved.revisions[1].id).facts.length);
  } finally {
    f.cleanup();
  }
});

test('M1 deterministic diff: insert/delete/modify/indent/repeated lines/final newline; reconstruct both sides from shared mapping', () => {
  for (const [before, after] of [
    ['a', 'a\nb'],
    ['a\nb', 'a'],
    ['hello world', 'hello friend'],
    ['  a', ' a'],
    ['a\nx\na\nx', 'a\na\nx'],
    ['a\r\nb', 'a\nb'],
    ['a', 'a\n'],
    ['', 'new'],
  ]) {
    const diff = documentDiff(before, after, 'old', 'new');
    assert.deepEqual(diff, documentDiff(before, after, 'old', 'new'));
    assert.equal(
      diff.rows
        .filter(r => r.oldLine !== undefined)
        .map(r => r.oldText)
        .join('\n'),
      before.replace(/\r\n/g, '\n'),
    );
    assert.equal(
      diff.rows
        .filter(r => r.newLine !== undefined)
        .map(r => r.newText)
        .join('\n'),
      after.replace(/\r\n/g, '\n'),
    );
    assert.equal(diff.oldRevisionId, 'old');
    assert.equal(diff.newRevisionId, 'new');
    for (const row of diff.rows.filter(r => r.type !== 'unchanged'))
      assert.ok(diff.facts.some(f => f.id === row.factId));
  }
  assert.equal(documentDiff('a\r\nb', 'a\nb', '', '').facts.length, 0);
  assert.ok(documentDiff('hello world', 'hello friend', '', '').rows[0].words?.some(w => w.added));
});

test('M1 API offline: register, scan, open, large save, conflict, search, revisions, diff; corrupt SQLite leaves settings available', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m1-api-'));
  process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'legacy.json');
  process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
  process.env.PROMPT_MANAGER_NO_LISTEN = '1';
  delete process.env.GEMINI_API_KEY;
  const root = path.join(directory, 'corpus');
  fs.mkdirSync(root);
  fs.writeFileSync(path.join(root, 'a.txt'), 'before');
  const { app, localWorkspaceApi } = await import('../server');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  const request = async (route: string, body?: any, method = 'POST') => {
    const res = await fetch(
      url + route,
      body === undefined ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    );
    return { status: res.status, data: (await res.json()) as any };
  };
  try {
    const workspace = await request('/api/local/workspaces', { rootPath: root });
    assert.equal(workspace.status, 201);
    const doc = (await request(`/api/local/workspaces/${workspace.data.id}/scan`, {})).data.documents[0];
    const opened = (await request(`/api/local/documents/${doc.id}`)).data;
    const saved = await request(
      `/api/local/documents/${doc.id}`,
      { content: 'large '.repeat(25000), expectedHash: opened.hash },
      'PUT',
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.data.revisions.length, 2);
    assert.equal(
      (await request(`/api/local/documents/${doc.id}`, { content: 'stale', expectedHash: opened.hash }, 'PUT')).status,
      409,
    );
    assert.equal((await request(`/api/local/workspaces/${workspace.data.id}/search?q=large`)).data.hits.length, 1);
    const revisions = (await request(`/api/local/documents/${doc.id}/revisions`)).data;
    assert.equal((await request(`/api/local/revisions/${revisions[0].id}`)).data.content, 'before');
    assert.equal((await request(`/api/local/diff?old=${revisions[0].id}&new=${revisions[1].id}`)).data.facts.length, 1);
    assert.equal((await request('/api/health')).data.hasApiKey, false);
    const corpus = fs.readFileSync(path.join(root, 'a.txt'));
    // A separate router instance exercises initialization failure without mutating an open SQLite connection.
    const { workspaceApi } = await import('../backend/workspace-api');
    const corruptData = path.join(directory, 'corrupt');
    fs.mkdirSync(corruptData);
    fs.writeFileSync(path.join(corruptData, 'workspace.sqlite'), 'bad sqlite');
    process.env.PROMPT_MANAGER_WORKSPACE_DATA = corruptData;
    app.use('/fixture-corrupt', workspaceApi());
    const failed = await request('/fixture-corrupt/workspaces');
    assert.equal(failed.status, 500);
    assert.match(failed.data.error, /không reset/);
    assert.equal((await request('/api/ai/state')).status, 200);
    assert.deepEqual(fs.readFileSync(path.join(root, 'a.txt')), corpus);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    localWorkspaceApi.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
