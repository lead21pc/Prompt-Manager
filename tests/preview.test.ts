import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLATFORMS,
  countLines,
  detectPlatform,
  inspectInstruction,
  splitFrontmatter,
  targetLimit,
  withLimits,
} from '../src/instruction-platforms';
import { parseSource } from '../backend/document-parser';

const platform = (id: string) => PLATFORMS.find(p => p.id === id)!;
const levels = (id: string, text: string, file = '') => inspectInstruction(platform(id), text, file).map(c => c.level);
const problems = (id: string, text: string, file = '') =>
  inspectInstruction(platform(id), text, file)
    .filter(c => ['warn', 'error'].includes(c.level))
    .map(c => c.text)
    .join('\n');

test('Preview limits: exact boundary, each plan separately, advice is a warning and unofficial numbers say so', () => {
  assert.deepEqual(levels('chatgpt', 'a'.repeat(1500)), ['ok', 'ok']);
  assert.deepEqual(levels('chatgpt', 'a'.repeat(1501)), ['error', 'ok']);
  assert.deepEqual(levels('chatgpt', 'a'.repeat(5001)), ['error', 'error']);
  assert.match(problems('chatgpt', 'a'.repeat(1501)), /1\.501\/1\.500 ký tự, vượt giới hạn 1\./);
  assert.match(problems('cursor', 'x\n'.repeat(501)), /khuyến nghị.*chưa có nguồn chính thức/);
  assert.deepEqual(levels('claude-code', 'x\n'.repeat(200)), ['ok']);
  assert.deepEqual(levels('claude-code', 'x\n'.repeat(201)), ['warn']);
  for (const [id, max] of [
    ['chatgpt-project', 8000],
    ['claude-project', 32768],
  ] as const) {
    assert.deepEqual(levels(id, 'a'.repeat(max)), ['ok']);
    assert.deepEqual(levels(id, 'a'.repeat(max + 1)), ['error']);
    assert.match(problems(id, 'a'.repeat(max + 1)), /vượt giới hạn 1 \(thấy trong app, hãng không công bố\)/);
  }
  const mine = withLimits(platform('claude-project'), { 'claude-project': 100, 'chatgpt:free': 5 });
  assert.match(inspectInstruction(mine, 'a'.repeat(101))[0].text, /101\/100 ký tự, vượt giới hạn 1 \(số của bạn\)/);
  assert.equal(targetLimit('chatgpt:free', { 'chatgpt:free': 5 })?.max, 5);
  assert.equal(targetLimit('chatgpt:paid', { 'chatgpt:free': 5 })?.max, 5000);
  assert.equal(platform('claude-project').limits[0].max, 32768);
  assert.deepEqual(levels('agents-md', 'a'.repeat(9000), 'AGENTS.md'), ['info']);
  assert.match(problems('chatgpt', 'Tiếng Việt'.normalize('NFD')), /NFD/);
  assert.equal(countLines(''), 0);
  assert.equal(countLines('a'), 1);
  assert.equal(countLines('a\r\nb\r\n'), 2);
  assert.equal(countLines('a\n\n'), 2);
  for (const p of PLATFORMS) for (const l of p.limits) if (l.official) assert.match(p.source!, /^https:/);
});

test('Preview platform detection follows file conventions and leaves ordinary files undecided', () => {
  for (const [file, id] of [
    ['CLAUDE.md', 'claude-code'],
    ['skills\\audit\\SKILL.md', 'agent-skill'],
    ['.cursor/rules/a.mdc', 'cursor'],
    ['.github/copilot-instructions.md', 'copilot'],
    ['.github/instructions/ts.instructions.md', 'copilot'],
    ['AGENTS.md', 'agents-md'],
    ['notes.md', undefined],
    ['my-claude.md', undefined],
  ] as const)
    assert.equal(detectPlatform(file), id, file);
});

test('Preview frontmatter: fields, CRLF, broken YAML and horizontal rules; per-platform requirements', () => {
  assert.deepEqual(splitFrontmatter('---\r\nname: a\r\n---\r\nbody'), {
    raw: '---\r\nname: a\r\n---\r\n',
    body: 'body',
    fields: { name: 'a' },
  });
  assert.equal(splitFrontmatter('---\nMột đoạn văn.\n---\nbody').raw, '');
  assert.deepEqual(splitFrontmatter('---\n---\nbody').fields, {});
  assert.ok(splitFrontmatter('---\nname: [\n---\nbody').error);
  assert.equal(problems('agent-skill', '---\nname: audit-ci\ndescription: Kiểm toán CI.\n---\nbody'), '');
  assert.match(problems('agent-skill', 'body'), /name[\s\S]*description/);
  assert.match(
    problems('agent-skill', `---\nname: Claude Audit\ndescription: ${'d'.repeat(1025)}\n---\n`),
    /chữ thường[\s\S]*1\.025\/1\.024/,
  );
  assert.match(problems('copilot', 'x', '.github/instructions/a.instructions.md'), /applyTo/);
  assert.equal(problems('copilot', 'x', '.github/copilot-instructions.md'), '');
  assert.match(problems('chatgpt', '---\nname: a\n---\nx'), /văn bản thường/);
});

test('Markdown structure: frontmatter is not read as a heading and line numbers are unchanged', () => {
  assert.deepEqual(parseSource('---\nname: a\ndescription: b\n---\n# Real\ntext', 'markdown').entries, [
    { path: 'Real', title: 'Real', line: 5, endLine: 6, parent: undefined },
  ]);
  assert.equal(parseSource('Title\n---\ntext', 'markdown').entries[0].title, 'Title');
});
