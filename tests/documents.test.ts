import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore } from '../backend/workspace';
import { coreSentences, VersionStore } from '../backend/versions';
import { fillVariables, guessKind, variables } from '../src/document-kind';
import { joinTarget, splitTarget } from '../src/instruction-platforms';

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-documents-')),
    root = path.join(dir, 'root'),
    data = path.join(dir, 'data');
  fs.mkdirSync(root);
  const f = {
    root: fs.realpathSync(root),
    data,
    store: new WorkspaceStore(data),
    write: (name: string, text: string) => {
      const file = path.join(root, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    },
    restart: () => {
      f.store.close();
      f.store = new WorkspaceStore(data);
    },
    done: () => {
      f.store.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return f;
}

test('Kinds: file name before folders, near folders before far ones, placeholders last, unknown stays unknown', () => {
  assert.equal(guessKind('AGENTS.md'), 'agents');
  assert.equal(guessKind('repo/.cursor/rules/style.mdc'), 'agents');
  assert.equal(guessKind('FTH_CI_version_v3.4.md'), 'ci');
  assert.equal(guessKind('global-instructions/chatgpt v8.4.1-near.txt'), 'ci');
  assert.equal(guessKind('prompts\\email.md'), 'prompt');
  assert.equal(guessKind('prompts/HUB_CI_v2.1.md'), 'ci');
  assert.equal(guessKind('email.md', 'Viết cho {{ khách }}'), 'prompt');
  assert.equal(guessKind('notes.md', 'Ghi chú'), null);
  assert.equal(guessKind('prompts/README.md'), null);
  assert.equal(guessKind('circle.md'), null);
});
test('Placeholders: listed once in order, filled everywhere, left as written when empty', () => {
  const text = '{{tên}} và {{ việc }} rồi {{tên}}; {{}} {{a\nb}}';
  assert.deepEqual(variables(text), ['tên', 'việc']);
  assert.equal(fillVariables(text, { tên: 'An $& $1' }), 'An $& $1 và {{ việc }} rồi An $& $1; {{}} {{a\nb}}');
});

test('Kind: guessed again on every scan until the person sets it; the file is never marked', () => {
  const f = fixture();
  try {
    f.write('a.md', 'ghi chú');
    const id = f.store.register(f.root).id,
      find = () => f.store.scan(id).documents[0];
    assert.deepEqual([find().kind, find().kindBasis], [null, 'guessed']);
    f.write('a.md', 'gửi {{ai}}');
    assert.equal(find().kind, 'prompt');
    f.store.setKind(find().id, 'ci');
    f.restart();
    assert.deepEqual([find().kind, find().kindBasis], ['ci', 'set']);
    assert.equal(fs.readFileSync(path.join(f.root, 'a.md'), 'utf8'), 'gửi {{ai}}');
    assert.equal(f.store.setKind(find().id, null).kind, 'prompt');
    assert.throws(() => f.store.setKind(find().id, 'x' as any), /Loại file/);
  } finally {
    f.done();
  }
});

test('Create file: folders inside the root, chosen kind, never replaces or escapes', () => {
  const f = fixture();
  try {
    const id = f.store.register(f.root).id,
      made = f.store.create(id, 'mới/thư chào.md', 'một\r\nhai\n', 'ci');
    assert.equal(fs.readFileSync(path.join(f.root, 'mới', 'thư chào.md'), 'utf8'), 'một\nhai\n');
    assert.deepEqual([made.kind, made.kindBasis, f.store.revisions(made.id).length], ['ci', 'set', 1]);
    assert.throws(() => f.store.create(id, 'mới/thư chào.md', 'đè'), /Đã có file cùng tên/);
    assert.equal(fs.readFileSync(path.join(f.root, 'mới', 'thư chào.md'), 'utf8'), 'một\nhai\n');
    for (const name of [
      '../ngoài.md',
      '/tmp/x.md',
      'a//b.md',
      'con.md',
      'x:y.md',
      'dấu chấm./a.md',
      '.git/a.md',
      '',
      'a\0.md',
    ])
      assert.throws(() => f.store.create(id, name), /không hợp lệ/, name);
    assert.throws(() => f.store.create(id, 'a.exe'), /đuôi/);
    const outside = path.join(path.dirname(f.root), 'outside');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(f.root, 'link'), 'junction');
    assert.throws(() => f.store.create(id, 'link/a.md'), /symlink/);
    assert.deepEqual(fs.readdirSync(outside), []);
  } finally {
    f.done();
  }
});

test('Drafts survive a restart; recovery copies come every five minutes, on drop, and expire after seven days', () => {
  const f = fixture(),
    minute = 60_000,
    start = Date.now() - 10 * 24 * 60 * minute;
  try {
    f.write('a.md', 'gốc');
    const workspace = f.store.register(f.root).id,
      doc = f.store.scan(workspace).documents[0];
    f.store.saveDraft(doc.id, 'một', doc.currentHash, start);
    f.store.saveDraft(doc.id, 'hai', doc.currentHash, start + minute);
    f.restart();
    assert.equal(f.store.draft(doc.id)!.content, 'hai');
    assert.equal(f.store.drafts(workspace).length, 1);
    assert.deepEqual(
      f.store.recovery(doc.id).map(c => c.content),
      ['một'],
    );
    f.store.saveDraft(doc.id, 'ba', doc.currentHash, start + 5 * minute);
    f.store.saveDraft(doc.id, 'bốn', doc.currentHash, start + 6 * minute);
    assert.deepEqual(
      f.store.dropDraft(doc.id, start + 7 * minute).map(c => c.content),
      ['bốn', 'ba', 'một'],
    );
    assert.equal(f.store.draft(doc.id), undefined);
    assert.equal(fs.readFileSync(path.join(f.root, 'a.md'), 'utf8'), 'gốc');
    f.store.saveDraft(doc.id, 'mới', doc.currentHash, Date.now());
    assert.deepEqual(
      f.store.recovery(doc.id).map(c => c.content),
      ['mới'],
    );
  } finally {
    f.done();
  }
});

test('restoring a recovery copy preserves the replaced draft atomically, including within five minutes', () => {
  const f = fixture();
  try {
    f.write('a.md', 'saved');
    f.write('b.md', 'other');
    const ws = f.store.register(f.root).id,
      [doc, other] = f.store.scan(ws).documents,
      hash = doc.currentHash;
    f.store.saveDraft(doc.id, 'earlier', hash);
    const copy = f.store.recovery(doc.id)[0];
    f.store.saveDraft(doc.id, 'latest', hash);
    const previous = { content: 'latest', expectedHash: hash };
    assert.throws(() => f.store.restoreDraft(other.id, copy.id, previous), /khôi phục/);
    assert.throws(() => f.store.restoreDraft(doc.id, copy.id, { ...previous, content: 'stale' }), /thay đổi/);
    // A failure while keeping the replaced text must roll back the whole restore.
    f.store.db.exec(
      "CREATE TRIGGER fail_restore BEFORE INSERT ON recovery BEGIN SELECT RAISE(ABORT, 'injected recovery failure'); END",
    );
    assert.throws(() => f.store.restoreDraft(doc.id, copy.id, previous), /injected recovery failure/);
    assert.equal(f.store.draft(doc.id)!.content, 'latest');
    f.store.db.exec('DROP TRIGGER fail_restore');
    assert.equal(f.store.restoreDraft(doc.id, copy.id, previous).content, 'earlier');
    f.restart();
    assert.equal(f.store.draft(doc.id)!.content, 'earlier');
    assert.ok(f.store.recovery(doc.id).some(c => c.content === 'latest'));
    assert.equal(fs.readFileSync(path.join(f.root, 'a.md'), 'utf8'), 'saved');
    // Restoring from a clean editor, with no draft row, also keeps the text it replaces.
    f.store.dropDraft(doc.id);
    f.store.restoreDraft(doc.id, copy.id, { content: 'saved', expectedHash: hash });
    assert.ok(f.store.recovery(doc.id).some(c => c.content === 'saved'));
  } finally {
    f.done();
  }
});

test('Version lines and borrowed core: three projects share one platform, the core lives in another folder, drift is reported by line', () => {
  const f = fixture();
  try {
    assert.deepEqual(splitTarget(joinTarget('chatgpt-project', ' FTH ')), {
      id: 'chatgpt-project',
      line: 'FTH',
      name: 'ChatGPT · Project instructions',
    });
    f.write('global/ci v1.md', '# Core\n- Không bịa nguồn hay số liệu.\n- Hỏi lại khi thiếu dữ kiện quan trọng.\n');
    f.write(
      'global/ci v2.md',
      '# Core\n- Không bịa nguồn hay số liệu.\n- Hỏi lại khi thiếu dữ kiện quan trọng.\n- Nói rõ phần nào chưa kiểm chứng.\n',
    );
    f.write('project/a.md', '# Dự án\n1. **Không bịa** nguồn hay số liệu.\n- Quy tắc riêng của dự án này.\n');
    const versions = new VersionStore(f.store),
      global = f.store.register(path.join(f.root, 'global')).id,
      project = f.store.register(path.join(f.root, 'project')).id;
    const item = (d: { id: string; currentHash: string }, label: string) => ({
      documentId: d.id,
      expectedHash: d.currentHash,
      label,
      kind: 'major' as const,
    });
    const [g1, g2] = f.store.scan(global).documents,
      own = f.store.scan(project).documents[0];
    const [v1, v2] = versions.register({
      workspaceId: global,
      target: 'chatgpt:paid',
      status: 'experiment',
      suggestParents: true,
      items: [item(g1, 'v1'), item(g2, 'v2')],
    });
    const base = { workspaceId: project, status: 'active' as const, suggestParents: false };
    versions.register({ ...base, target: 'chatgpt-project#FTH', items: [item(own, 'v1')] });
    const [fth, hub] = versions.register({ ...base, target: 'chatgpt-project#Hub', items: [item(own, 'v1')] });
    assert.deepEqual([fth.status, hub.status], ['active', 'active']);
    for (const target of ['prompt', 'prompt# ', 'nowhere#x', 'chatgpt-project#' + 'x'.repeat(61)])
      assert.throws(() => versions.register({ ...base, target, items: [item(own, 'v9')] }));
    assert.throws(() => versions.core(project, fth.id), /chưa ghi core/);
    versions.patch(project, fth.id, { coreId: v1.id });
    assert.equal(versions.names().length, 4);
    // An experiment is not yet the core; putting v2 in use makes the borrowed v1 old.
    assert.equal(versions.core(project, fth.id).latest, undefined);
    versions.patch(global, v2.id, { status: 'active' });
    const report = versions.core(project, fth.id);
    assert.deepEqual([report.core.label, report.latest?.label, report.total, report.kept], ['v1', 'v2', 2, 1]);
    assert.deepEqual(
      [report.missing, report.pending],
      [['Hỏi lại khi thiếu dữ kiện quan trọng.'], ['Nói rõ phần nào chưa kiểm chứng.']],
    );
    // Short prohibitions are rules too: dropping them shows, instead of shrinking the total they are counted in.
    assert.deepEqual(
      coreSentences('# Phạm vi\nPhải đọc toàn bộ tài liệu trước khi trả lời.\n- Không sửa.\n- Không xóa.'),
      ['Phải đọc toàn bộ tài liệu trước khi trả lời.', 'Không sửa.', 'Không xóa.'],
    );
    versions.patch(global, v2.id, { parentId: null });
    assert.throws(() => versions.remove(global, v1.id), /lấy core từ bản này/);
    assert.throws(() => versions.patch(project, fth.id, { coreId: 'x' }), /không tồn tại/);
    assert.throws(() => versions.patch(project, fth.id, { coreId: fth.id }), /dòng phiên bản khác/);
    versions.patch(project, fth.id, { coreId: null });
    assert.equal(versions.remove(global, v1.id).length, 1);
  } finally {
    f.done();
  }
});
