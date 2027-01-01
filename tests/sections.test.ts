import { test } from 'node:test';
import assert from 'node:assert/strict';
import { similarRules, splitParts, splitSections } from '../src/sections';

test('Sections: headings and opening tags outside code fences, with exact ranges', () => {
  const text =
    'mở đầu\n# Vai trò #\nmột\n```md\n# không phải tiêu đề\n```\n## Giọng\nhai\n<ví_dụ kind="x">\nba\n</ví_dụ>\n';
  const sections = splitSections(text);
  assert.deepEqual(
    sections.map(s => [s.title, s.level, s.line]),
    [
      ['', 0, 1],
      ['Vai trò', 1, 2],
      ['Giọng', 2, 7],
      ['<ví_dụ>', 1, 9],
    ],
  );
  assert.equal(sections.map(s => text.slice(s.start, s.end)).join(''), text);
  assert.deepEqual(
    splitSections('# A\nx').map(s => s.title),
    ['A'],
  );
  assert.deepEqual(
    splitSections('').map(s => s.title),
    [''],
  );
});
test('Parts: a text far over the model limit is covered completely, each piece within the size', () => {
  const text =
    Array.from(
      { length: 40 },
      (_, i) => `## Mục ${i}\n${`Dòng quy tắc số ${i}.\n`.repeat(i === 7 ? 1200 : 40)}\n`,
    ).join('') + 'x'.repeat(30000);
  assert.ok(text.length > 80000);
  const parts = splitParts(text);
  assert.ok(parts.every(p => p.end - p.start <= 12000));
  assert.equal(parts.map(p => text.slice(p.start, p.end)).join(''), text);
  assert.ok(parts.length < 20, 'short sections share a call');
  assert.ok(parts[0].titles.includes('Mục 0') && parts[0].titles.includes('Mục 1'));
  assert.equal(text.split('\n')[parts[1].line - 1], text.slice(parts[1].start).split('\n')[0]);
  assert.deepEqual(splitParts('  \n '), []);
});
test('Similar rules: repeated and reworded lines are paired with their sections; short lines, headings and code are not', () => {
  const text =
    '# A\n- Không bịa nguồn hoặc số liệu trong câu trả lời.\nNgắn thôi.\n# B\n1. **Không bịa** nguồn hoặc số liệu trong câu trả lời.\n- Không bịa nguồn, số liệu trong mọi câu trả lời.\n- Trả lời bằng tiếng Việt trừ khi được yêu cầu khác.\n```\nKhông bịa nguồn hoặc số liệu trong câu trả lời.\n```\nNgắn thôi.';
  assert.deepEqual(
    similarRules(text).map(r => [r.a.line, r.b.line, r.same, r.a.section, r.b.section]),
    [
      [2, 5, true, 'A', 'B'],
      [2, 6, false, 'A', 'B'],
      [5, 6, false, 'B', 'B'],
    ],
  );
  const long = Array.from(
      { length: 3000 },
      (_, i) => `- Quy tắc ${i} nói về việc ${i * 7} trong hoàn cảnh ${i * 13} của người dùng ${i}.`,
    ).join('\n'),
    start = process.cpuUsage();
  similarRules(long);
  assert.ok(process.cpuUsage(start).user < 4_000_000, 'seconds of processor time, so a busy computer does not fail it');
});
