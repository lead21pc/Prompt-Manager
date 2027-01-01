import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportDocument } from '../backend/export';
import { WorkspaceError, WorkspaceStore } from '../backend/workspace';
import { buildExports, exportProblems, slug, sourceFields } from '../src/export-formats';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-export-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));
const write = (root: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const all = ['agents-md', 'claude-md', 'claude-skill', 'agy-skill', 'cursor', 'copilot'];

test('export formats: names from the file, the frontmatter each tool needs, and what stops an export', () => {
  assert.equal(slug('rules/Quy tắc lõi v2.md'), 'quy-tac-loi-v2');
  assert.equal(slug('.claude/skills/Đọc PR/SKILL.md'), 'doc-pr');
  assert.deepEqual(sourceFields('---\nname: Review Code\ndescription: " Reviews a diff. "\n---\nBody', 'x/SKILL.md'), {
    name: 'review-code',
    description: 'Reviews a diff.',
  });
  assert.deepEqual(sourceFields('# Rules', 'core v1.md'), { name: 'core-v1', description: '' });
  const request = { formats: all as any, name: 'core-rules', description: 'House rules for\nthis repo.' };
  const files = Object.fromEntries(
    buildExports('---\nowner: me\n---\n\n# Rules\r\n- Ask first.', 'AGENTS.md', request).map(f => [f.path, f.content]),
  );
  assert.deepEqual(Object.keys(files), [
    'AGENTS.md',
    'CLAUDE.md',
    '.claude/skills/core-rules/SKILL.md',
    '.agents/skills/core-rules/SKILL.md',
    '.cursor/rules/core-rules.mdc',
    '.github/copilot-instructions.md',
  ]);
  // Frontmatter that belongs to another tool is not carried; each file ends with one line break.
  assert.equal(files['AGENTS.md'], '# Rules\n- Ask first.\n');
  assert.equal(files['.github/copilot-instructions.md'], '# Rules\n- Ask first.\n');
  assert.equal(
    files['.claude/skills/core-rules/SKILL.md'],
    '---\nname: core-rules\ndescription: House rules for this repo.\n---\n\n# Rules\n- Ask first.\n',
  );
  assert.equal(
    files['.cursor/rules/core-rules.mdc'],
    '---\ndescription: House rules for this repo.\nalwaysApply: true\n---\n\n# Rules\n- Ask first.\n',
  );
  // A skill keeps its other fields; a Cursor rule keeps its own frontmatter, globs and all.
  assert.match(
    buildExports('---\nname: old\ndescription: d\nallowed-tools: Read\n---\nBody', 'a/SKILL.md', {
      ...request,
      formats: ['agy-skill'],
    })[0].content,
    /^---\nname: core-rules\ndescription: House rules for this repo\.\nallowed-tools: Read\n---\n\nBody\n$/,
  );
  assert.equal(
    buildExports('---\nglobs: src/**/*.ts\nalwaysApply: false\n---\nUse strict types.', 'ts.mdc', {
      ...request,
      formats: ['cursor'],
    })[0].content,
    '---\nglobs: src/**/*.ts\nalwaysApply: false\n---\n\nUse strict types.\n',
  );
  const english = (r: any) => exportProblems({ formats: [], name: '', description: '', ...r }).map(p => p[1]);
  assert.deepEqual(english({}), ['Choose at least one place to export to.']);
  assert.deepEqual(english({ formats: ['agents-md', 'copilot'] }), []);
  assert.match(english({ formats: ['cursor'], name: 'Bad Name', description: 'x' })[0], /lowercase letters/);
  assert.match(
    english({ formats: ['claude-skill'], name: 'claude-helper', description: 'x' })[0],
    /must not contain "anthropic" or "claude"/,
  );
  assert.match(english({ formats: ['cursor'], name: 'con', description: 'x' })[0], /keeps this name for a device/);
  assert.deepEqual(english({ formats: ['cursor'], name: 'console', description: 'x' }), []);
  // A description YAML would read as something else is quoted, so Cursor reads it back as written.
  assert.match(
    buildExports('# R', 'r.md', { formats: ['cursor'], name: 'r', description: 'Rules: ask first' })[0].content,
    /^---\ndescription: "Rules: ask first"\nalwaysApply: true\n---/,
  );
  assert.deepEqual(english({ formats: ['agy-skill'], name: 'claude-helper', description: '' }), [
    'Skills and Cursor rules need a description: the agent reads it to know when to use them.',
  ]);
  assert.match(english({ formats: ['cursor'], name: 'a', description: '<b>x</b>' })[0], /XML/);
});

test('export: writes the saved file under the chosen folder, says first what it will write, and never replaces a file', () => {
  const root = path.join(directory, 'rules'),
    target = path.join(directory, 'project');
  fs.mkdirSync(target);
  write(root, 'core v1.md', '# Rules\n- Ask first.\n');
  write(target, 'AGENTS.md', 'theirs\n');
  const store = new WorkspaceStore(path.join(directory, 'data'));
  try {
    const ws = store.register(root),
      doc = store.scan(ws.id).documents.find(d => d.relativePath === 'core v1.md')!;
    const body = { documentId: doc.id, folder: target, formats: all, name: 'core-v1', description: 'House rules.' };
    const plan = exportDocument(store, { ...body, dry: true });
    assert.deepEqual(
      plan.files.map(f => [f.path, f.status]),
      [
        ['AGENTS.md', 'exists'],
        ['CLAUDE.md', 'new'],
        ['.claude/skills/core-v1/SKILL.md', 'new'],
        ['.agents/skills/core-v1/SKILL.md', 'new'],
        ['.cursor/rules/core-v1.mdc', 'new'],
        ['.github/copilot-instructions.md', 'new'],
      ],
    );
    assert.equal(fs.existsSync(path.join(target, '.claude')), false, 'a dry run creates no folder');
    const done = exportDocument(store, body);
    assert.deepEqual(
      done.files.map(f => f.status),
      ['exists', 'written', 'written', 'written', 'written', 'written'],
    );
    assert.equal(fs.readFileSync(path.join(target, 'AGENTS.md'), 'utf8'), 'theirs\n');
    assert.equal(fs.readFileSync(path.join(target, 'CLAUDE.md'), 'utf8'), '# Rules\n- Ask first.\n');
    // The saved file is what goes out, and a second export after a change still leaves every file as it was.
    write(root, 'core v1.md', '# Rules\n- Changed.\n');
    store.scan(ws.id);
    assert.deepEqual(
      exportDocument(store, body).files.map(f => f.status),
      Array(6).fill('exists'),
    );
    assert.equal(
      fs.readFileSync(path.join(target, '.github/copilot-instructions.md'), 'utf8'),
      '# Rules\n- Ask first.\n',
    );

    const refused = (extra: any, pattern: RegExp) =>
      assert.throws(
        () => exportDocument(store, { ...body, ...extra }),
        (e: any) => e instanceof WorkspaceError && pattern.test(e.message),
      );
    refused({ folder: 'relative/folder' }, /tuyệt đối/);
    refused({ folder: path.join(directory, 'missing') }, /Không tìm thấy thư mục/);
    refused({ folder: path.join(directory, 'data') }, /metadata/);
    refused({ name: 'Bad' }, /chữ thường/);
    // A folder on the way that leads somewhere else is not followed.
    const linked = path.join(directory, 'linked'),
      elsewhere = path.join(directory, 'elsewhere');
    fs.mkdirSync(linked);
    fs.mkdirSync(elsewhere);
    fs.symlinkSync(elsewhere, path.join(linked, '.cursor'), 'junction');
    refused({ folder: linked, formats: ['cursor'] }, /symlink/);
    assert.deepEqual(fs.readdirSync(elsewhere), []);
  } finally {
    store.close?.();
  }
});
