import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { differences } from '../src/differences';
import {
  bySection,
  count,
  headline,
  opinions,
  patchText,
  reach,
  reviewFirst,
  rewordingKey,
  rewordings,
  sectionOf,
} from '../src/compare-summary';
import type { MeaningItem } from '../src/differences';

const a = `# Scope
- Never delete a file without asking.
- Ask before any change to a file.
- Keep the scope of the request.

# Report
- Say plainly what failed.
- Report what was not tested.
`;
const b = `# Scope
- Ask only before a risky change to a file.
- Keep the scope of the request.
- Report what was not tested.

# Report
- Say plainly what failed.
- Always name the files you touched.
`;
const n = (v: number) => v.toLocaleString('vi-VN');

test('the overview: differences per section, a headline and what to read first', () => {
  const list = differences(a, b);
  assert.deepEqual(count(list), { changed: 1, lost: 1, added: 1, moved: 1 });
  // A lost sentence sits under its heading in A; a moved one under its heading in B.
  assert.deepEqual(
    list.map(d => [d.kind, sectionOf(d)]),
    [
      ['lost', 'Scope'],
      ['changed', 'Scope'],
      ['moved', 'Scope'],
      ['added', 'Report'],
    ],
  );
  assert.deepEqual(
    bySection(list).map(r => [r.name, r.total]),
    [
      ['Scope', 3],
      ['Report', 1],
    ],
  );
  assert.deepEqual(headline(list, n), ['1 câu của A không còn trong B', '1 sentence of A is not in B']);
  assert.deepEqual(headline([], n)[1], 'The wording of the two versions is the same.');
  assert.deepEqual(
    headline(
      list.filter(d => d.kind !== 'lost'),
      n,
    ),
    ['1 câu được viết lại', '1 sentence was reworded'],
  );
  // A rule that loses "never" or changes around "only" comes before a new rule that says "always".
  assert.deepEqual(
    reviewFirst(list).map(r => r.reason[1]),
    ['Lost · says “never”', 'Changed · “any” to “only … a risky”', 'Added · says “always”'],
  );
});

test('the overview: past five sections the rest share one row, and the headline names the busiest section', () => {
  const many = Array.from(
    { length: 8 },
    (_, i) => `# Part ${i}\n- Rule ${i} one.\n${i < 2 ? `- Rule ${i} two.\n- Rule ${i} three.\n` : ''}`,
  ).join('\n');
  const list = differences(many, '# Part 0\n- Something else entirely.\n');
  const rows = bySection(list);
  // Each heading of A that is gone counts as a lost sentence too.
  assert.equal(rows.length, 6);
  assert.deepEqual(
    rows.slice(0, 2).map(r => [r.name, r.total]),
    [
      ['Part 0', 4],
      ['Part 1', 4],
    ],
  );
  assert.deepEqual([rows[5].other, rows[5].total], [true, 6]);
  assert.equal(
    rows.reduce((sum, r) => sum + r.total, 0),
    list.length,
  );
  assert.match(headline(list, n)[1], /^19 sentences of A are not in B, most of them under Part 1$/);
});

test('what the agent said, counted, and lost rules it found kept elsewhere with a checked quote', () => {
  const list = differences(a, b),
    [lost, changed] = list;
  const answers: Record<string, MeaningItem> = {
    [lost.id]: {
      id: lost.id,
      meaning: 'same',
      explanation: '',
      quote: 'Ask only before a risky change to a file.',
      quoteVerified: true,
    },
    [changed.id]: { id: changed.id, meaning: 'weaker', explanation: '', quote: '', quoteVerified: true },
  };
  const told = opinions(list, answers);
  assert.deepEqual([told.asked, told.by.same, told.by.weaker, told.by.lost, told.kept], [2, 1, 1, 0, 1]);
  assert.equal(opinions(list, { ...answers, [lost.id]: { ...answers[lost.id], quoteVerified: false } }).kept, 0);
  // A real quote with an opinion that is not "kept" stays that opinion: it is counted apart and never as a rule found again.
  for (const meaning of ['unclear', 'different', 'weaker'] as const) {
    const told = opinions(list, { ...answers, [lost.id]: { ...answers[lost.id], meaning } });
    assert.deepEqual([told.kept, told.quotedOnly], [0, 1], meaning);
  }
});

test('a .patch that git applies to A to give B exactly, final newline included', () => {
  const patch = patchText('one\ntwo\n', 'one\nthree\n', 'x/A.md', 'B.md');
  assert.match(patch, /^=+\n--- a\/x\/A\.md\n\+\+\+ b\/B\.md\n@@ -1,2 \+1,2 @@\n one\n-two\n\+three\n$/);
  // Only the final newline differs: the patch says so instead of coming out empty.
  assert.match(
    patchText('Nội dung cũ', 'Nội dung cũ\n', 'A.md', 'B.md'),
    /-Nội dung cũ\n\\ No newline at end of file\n\+Nội dung cũ\n$/,
  );
  const git = spawnSync('git', ['--version']);
  if (git.status !== 0) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-patch-'));
  try {
    for (const [a, b] of [
      ['one\ntwo', 'one\nthree\n'],
      ['one\ntwo\n', 'one\nthree'],
      ['Nội dung cũ', 'Nội dung cũ\n'],
      ['a\r\nb\r\n', 'a\r\nc\r\n'],
    ]) {
      fs.writeFileSync(path.join(dir, 'A.md'), a);
      fs.writeFileSync(path.join(dir, 'p.patch'), patchText(a, b, 'A.md', 'A.md'));
      // Git for Windows turns autocrlf on by default, which would rewrite LF as CRLF on apply.
      const applied = spawnSync('git', ['-c', 'core.autocrlf=false', 'apply', '--unsafe-paths', 'p.patch'], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(applied.status, 0, applied.stderr);
      assert.equal(fs.readFileSync(path.join(dir, 'A.md'), 'utf8'), b, JSON.stringify([a, b]));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('possible rewordings: a lost and an added sentence that share some words, or that the agent tied together, and a join a person made', () => {
  const a =
    '# Rules\n- Report every claim that was not checked.\n- Never delete a file without asking first.\n- Keep it short.\n';
  const b =
    '# Rules\n- Mark each claim you could not check yourself.\n- Ask the user before you remove any file.\n- Keep it short.\n- Use plain words.\n';
  const list = differences(a, b),
    found = rewordings(list);
  assert.deepEqual(
    found.map(r => [r.lost.oldText, r.added.newText, r.by]),
    [['Report every claim that was not checked.', 'Mark each claim you could not check yourself.', 'words']],
  );
  // Too few shared words to suspect, but the agent quoted the added sentence as keeping the rule.
  const never = list.find(d => d.oldText?.startsWith('Never'))!;
  const told = rewordings(list, d =>
    d === never
      ? {
          id: never.id,
          meaning: 'same',
          explanation: '',
          quote: 'Ask the user before you remove any file',
          quoteVerified: true,
        }
      : undefined,
  );
  assert.deepEqual(
    told.map(r => [r.by, r.lost.oldText]),
    [
      ['agent', never.oldText],
      ['words', 'Report every claim that was not checked.'],
    ],
  );
  assert.deepEqual(
    rewordings(list, d =>
      d === never
        ? {
            id: never.id,
            meaning: 'same',
            explanation: '',
            quote: 'Ask the user before you remove any file',
            quoteVerified: false,
          }
        : undefined,
    ).length,
    1,
  );
  assert.equal(rewordings(list, undefined, new Set([rewordingKey(found[0])])).length, 0);
  // Joined, the two are one changed sentence, also for the server, which lists them the same way.
  const joined = differences(a, b, 0.5, [[found[0].lost.oldUnit!, found[0].added.newUnit!]]),
    one = joined.filter(d => d.joined);
  assert.deepEqual(
    one.map(d => [d.kind, d.oldText, d.newText]),
    [['changed', 'Report every claim that was not checked.', 'Mark each claim you could not check yourself.']],
  );
  assert.equal(joined.length, list.length - 1);
  assert.equal(rewordings(joined).length, 0);
  // A sentence changed in many places is read first for the strong word it rewrites, not for its pieces.
  assert.deepEqual(reviewFirst(joined).find(r => r.difference.joined)!.reason, [
    'Đổi · viết lại, quanh “every”',
    'Changed · rewritten, around “every”',
  ]);
  // A join that names sentences which are not lost and added is ignored.
  assert.deepEqual(
    differences(a, b, 0.5, [
      [0, 0],
      [99, 1],
    ]).map(d => d.kind),
    list.map(d => d.kind),
  );
});

test('what to read first: a rule reworded to reach less or more far, by its exceptions, conditions and level', () => {
  const reason = (a: string, b: string) => reach(a, b)?.reason[1];
  assert.equal(
    reason('You must run the tests first.', 'You should run the tests first.'),
    'Changed · weaker, “must” to “should”',
  );
  assert.equal(reason('You may log the request.', 'You must log the request.'), 'Changed · stronger, “may” to “must”');
  assert.equal(
    reason('Always answer in English.', 'Always answer in English unless the user writes in another language.'),
    'Changed · adds the exception “unless”',
  );
  assert.equal(
    reason('Do not edit generated files.', 'Do not edit generated files when the build runs.'),
    'Changed · adds the condition “when”',
  );
  assert.equal(reason('Ask if the request is vague.', 'Ask about the request.'), 'Changed · drops the condition “if”');
  // Vietnamese levels, and "khi" inside "trừ khi" is part of the exception, not a condition.
  assert.deepEqual(reach('Bạn phải trả lời bằng tiếng Việt.', 'Bạn nên trả lời bằng tiếng Việt.')?.reason, [
    'Đổi · hạ độ mạnh “phải” thành “nên”',
    'Changed · weaker, “phải” to “nên”',
  ]);
  assert.equal(
    reason('Không được xóa file trừ khi người dùng đồng ý.', 'Không được xóa file.'),
    'Changed · drops the exception “trừ khi”',
  );
  // A level change needs a level word on both sides; "cannot" and "could not" say what is impossible, not allowed.
  assert.equal(
    reach('Report every claim that was not checked.', 'Mark each claim you could not check yourself.'),
    null,
  );
  assert.equal(reach('You cannot reach the network.', 'You must not reach the network.'), null);
  assert.equal(reach('Keep the scope of the request.', 'Keep the scope of the task.'), null);

  // In the overview: a weaker rule is read among the first, and a new rule with an exception before other new rules.
  const list = differences(
    '# Rules\n- You must run the tests before every commit.\n- Never promise refunds.\n',
    '# Rules\n- You should run the tests before every commit.\n- Do not promise refunds unless the order is under 30 days old.\n- Always be friendly.\n',
  );
  assert.deepEqual(
    reviewFirst(list).map(r => r.reason[1]),
    [
      'Changed · weaker, “must” to “should”',
      'Lost · says “never”',
      'Added · has the exception “unless”',
      'Added · says “always”',
    ],
  );
});
