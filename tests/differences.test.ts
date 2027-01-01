import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { differences, questionText, shapeName, unseenLines } from '../src/differences';
import { WorkspaceStore } from '../backend/workspace';
import { ChangelogStore } from '../backend/changelog';
import { parseResult, resolveOperation } from '../backend/llm-operation';
import type { OperationRequest } from '../src/operation-types';

const brief = (a: string, b: string) => differences(a, b).map(d => [d.kind, d.oldText, d.newText]);
test('differences: changed, lost, added and moved sentences, in reading order, with lines and sections', () => {
  const a =
    '# Scope\n- Ask before any change to a file.\n- Mark every claim that was not checked.\n- Keep the scope.\n\n# Report\nSay plainly what failed. Report what was not tested. Stop when the goal is met.\n';
  const b =
    '# Scope\n- Ask only before a risky change to a file.\n- Report what was not tested.\n- Keep the scope.\n\n# Report\nSay plainly what failed. Stop when the goal is met. Name the module first.\n';
  const found = differences(a, b);
  assert.deepEqual(
    found.map(d => d.kind),
    ['changed', 'lost', 'moved', 'added'],
  );
  assert.deepEqual(
    found.map(d => d.id),
    ['d1', 'd2', 'd3', 'd4'],
  );
  assert.deepEqual(
    [found[2].oldLine, found[2].newLine, found[2].oldSection, found[2].newSection],
    [7, 3, 'Report', 'Scope'],
  );
  assert.ok(found[0].words!.some(w => w.added) && found[0].words!.some(w => w.removed));
  assert.equal(found[1].oldText, 'Mark every claim that was not checked.');
  assert.equal(found[3].newText, 'Name the module first.');
});
test('differences: format, line endings and hard wraps do not count; pairs are one to one', () => {
  assert.deepEqual(brief('- **Ask** first.\r\n- Keep it short.\r\n', '1. Ask first.\n2. Keep   it short.\n'), []);
  const long =
    'Before changing anything in the project, read the whole file and every caller of the function that will change.';
  assert.deepEqual(brief(long, long.replace('file and ', 'file and\n')), []);
  assert.deepEqual(brief('Same rule here.\nSame rule here.', 'Same rule here.'), [
    ['lost', 'Same rule here.', undefined],
  ]);
  assert.deepEqual(brief('', 'Hỏi trước khi sửa.'), [['added', undefined, 'Hỏi trước khi sửa.']]);
  assert.deepEqual(brief('x', 'x'), []);
  const lines = (word: string) =>
      Array.from(
        { length: 1500 },
        (_, i) => `Rule ${i} says that item ${i * 7} must ${word} before step ${i * 3}.`,
      ).join('\n'),
    before = process.cpuUsage().user;
  assert.equal(
    differences(lines('run'), lines('finish')).every(d => d.kind === 'changed'),
    true,
  );
  assert.ok((process.cpuUsage().user - before) / 1e6 < 6);
});
test('differences: marks that are content count; numbering, headings, fences and wrapped lines keep their place', () => {
  for (const [a, b] of [
    ['Read src/* first.', 'Read src/** first.'],
    ['Skip *.md and *.txt files.', 'Skip .md and .txt files.'],
    ['Use user_id here.', 'Use userid here.'],
    ['Edit __init__.py now.', 'Edit init.py now.'],
    ['Open C:\\safe_dir only.', 'Open C:\\safedir only.'],
    ['Match `*.md` only.', 'Match `.md` only.'],
  ])
    assert.deepEqual(
      brief(a, b).map(d => d[0]),
      ['changed'],
      a,
    );
  assert.deepEqual(
    brief(
      '**Ask first. Keep it short.**\nUse `user_id`, _not_ the ***name***.',
      'Ask first. Keep it short.\nUse user_id, not the name.',
    ),
    [],
  );
  assert.deepEqual(
    brief('## 1. Tone\nBe brief.\n## 2. Work\nAsk.', '## 1. Role\nAct.\n## 2. Tone\nBe brief.\n## 3. Work\nAsk.'),
    [
      ['added', undefined, '1. Role'],
      ['added', undefined, 'Act.'],
    ],
  );
  const wrapped =
      'Read the whole file and every caller of the function that will change\nbefore proceeding. Keep every secret private at all times.',
    [d] = differences(wrapped, wrapped.replace('at all times', 'and local'));
  assert.deepEqual([d.oldLine, d.newLine], [2, 2]);
  const [after] = differences(
    '# Setup\n```\n# install deps\n```\nRun it once.',
    '# Setup\n```\n# install deps\n```\nRun it twice.',
  );
  assert.deepEqual([after.oldSection, after.oldLine], ['Setup', 5]);
  assert.deepEqual(
    brief('```\nconst p = "*foo*";\n# note\n```', '```\nconst p = "foo";\nnote\n```').map(d => d[0]),
    ['changed', 'changed'],
  );
  const many = (text: string) => Array(200).fill(text).join('\n');
  assert.deepEqual(
    [
      ...new Set(
        differences(many('Always ask before editing files.'), many('Always ask before editing any files.')).map(
          d => d.kind,
        ),
      ),
    ],
    ['changed'],
  );
  const pushed = differences(
    many('Always ask before editing files.'),
    Array.from({ length: 1000 }, (_, i) => `Always number ${i} stays apart from everything.`).join('\n') +
      '\n' +
      many('Always ask before editing any files.'),
  );
  assert.equal(pushed.filter(d => d.kind === 'changed').length, 200);
});
test('differences: an item that leaves the one above it, a heading of another level and marks alone in code all count', () => {
  // The rule leaves the condition it stood under: the same words, another place in the outline.
  const [moved] = differences(
    '- Nếu tệp đang mở:\n  - Hỏi trước khi sửa.\n- Giữ phạm vi.',
    '- Nếu tệp đang mở:\n- Hỏi trước khi sửa.\n- Giữ phạm vi.',
  );
  assert.deepEqual(
    [moved.kind, moved.oldText, moved.newText, moved.oldShape, moved.newShape, moved.oldLine, moved.newLine],
    ['changed', 'Hỏi trước khi sửa.', 'Hỏi trước khi sửa.', { level: 1 }, {}, 2, 2],
  );
  assert.equal(shapeName(moved.oldShape!, 'en'), 'list item nested 1 level deep');
  assert.match(
    questionText([moved], 'a', 'b', 'vi'),
    /Vị trí trong dàn ý: mục con, lùi 1 cấp → câu hoặc mục ở ngoài cùng/,
  );
  const [heading] = differences('## Tests\nRun them.', '### Tests\nRun them.');
  assert.deepEqual([heading.kind, heading.oldShape, heading.newShape], ['changed', { heading: 2 }, { heading: 3 }]);
  // An object that became an array.
  assert.deepEqual(brief('```json\n{\n  "a": 1\n}\n```', '```json\n[\n  "a": 1\n]\n```'), [
    ['lost', '{', undefined],
    ['added', undefined, '['],
    ['lost', '}', undefined],
    ['added', undefined, ']'],
  ]);
  // A list indented with four spaces instead of two keeps its levels; bullets and wrapping still do not count.
  assert.deepEqual(
    brief('- One rule.\n    - Two rule.\n    - Three rule.', '- One rule.\n  - Two rule.\n  - Three rule.'),
    [],
  );
  assert.deepEqual(brief('Para.\n- Top item.\n  - Under it.', 'Para.\n- Top item.\n  - Under it.'), []);
});
test('lines the line diff finds changed and no sentence covers are named, so the list is not taken as complete', () => {
  const bullets = ['- Ask first.\n- Keep it short.', '* Ask first.\n* Keep it short.'];
  assert.deepEqual(unseenLines(bullets[0], bullets[1], differences(bullets[0], bullets[1])), {
    old: [1, 2],
    new: [1, 2],
  });
  const wrapped = [
    'Read the whole file and every caller of the function that will change\nbefore proceeding.',
    'Read the whole file and every caller of the function that will change\nbefore going on.',
  ];
  assert.deepEqual(
    unseenLines(wrapped[0], wrapped[1], differences(wrapped[0], wrapped[1])),
    { old: [], new: [] },
    'the second line belongs to the changed sentence',
  );
  assert.deepEqual(unseenLines('a\n\nb', 'a\nb', []), { old: [], new: [] }, 'blank lines do not count');
});
test('questions to paste elsewhere name every difference and carry both texts, in both languages', () => {
  const list = differences('Old rule text here.', 'Something else entirely now.');
  for (const lang of ['vi', 'en'] as const) {
    const text = questionText(list, 'AAA', 'BBB', lang);
    for (const part of ['[d1]', '[d2]', 'Old rule text here.', 'AAA', 'BBB']) assert.ok(text.includes(part));
  }
});
test('two folders: meaning request, checked answers, recorded change; other folders stay inactive', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-diff-')),
    store = new WorkspaceStore(path.join(directory, 'data'));
  try {
    for (const [name, text] of [
      ['global', 'Ask before any change.\nMark what was not checked.\nKeep the scope.'],
      [
        'project',
        'Ask before a risky change.\nKeep the scope.\nSay which claims were not checked, always.\nName the module.',
      ],
    ]) {
      fs.mkdirSync(path.join(directory, name));
      fs.writeFileSync(path.join(directory, name, 'ci.md'), text);
    }
    const one = store.register(path.join(directory, 'global')),
      two = store.register(path.join(directory, 'project'), false);
    assert.equal(store.active(), one.id);
    const a = store.scan(one.id).documents[0],
      b = store.scan(two.id, false).documents[0];
    assert.equal(store.active(), one.id);
    const diff = {
      left: { kind: 'current' as const, documentId: a.id },
      right: { kind: 'current' as const, documentId: b.id },
      leftHash: a.currentHash,
      rightHash: b.currentHash,
      factIds: ['d1', 'd2', 'd3'],
    };
    const request: OperationRequest = {
        contractVersion: 'm2-v1',
        workspaceId: one.id,
        operation: 'meaning',
        selections: [],
        diff,
        provider: 'p',
        model: 'm',
      },
      resolved = resolveOperation(store, request);
    assert.deepEqual(
      resolved.differences!.map(d => d.kind),
      ['changed', 'lost', 'added'],
    );
    assert.match(resolved.texts!.b, /Name the module/);
    const answer = (items: unknown[]) => {
      const r = parseResult('meaning', JSON.stringify({ items }), resolved);
      assert.equal(r.operation, 'meaning');
      return r.operation === 'meaning' ? r.items : [];
    };
    const items = answer([
      { id: 'd1', meaning: 'weaker', explanation: 'x' },
      { id: 'd2', meaning: 'same', explanation: 'y', quote: 'Say which claims were not checked, always.' },
      { id: 'd3', meaning: 'lost', explanation: 'z' },
    ]);
    assert.deepEqual(
      items.map(i => [i.meaning, i.quoteVerified]),
      [
        ['weaker', true],
        ['same', true],
        ['unclear', true],
      ],
    );
    assert.deepEqual(
      answer([{ id: 'd2', meaning: 'same', explanation: '', quote: 'Not in the text.' }]).map(i => [
        i.meaning,
        i.quoteVerified,
      ]),
      [
        ['unclear', true],
        ['same', false],
        ['unclear', true],
      ],
    );
    // Too long to send whole: a quote is still checked, but "nothing in the other text" cannot be known.
    const { texts, ...listOnly } = resolved,
      parsed = parseResult(
        'meaning',
        JSON.stringify({
          items: [
            { id: 'd1', meaning: 'weaker' },
            { id: 'd2', meaning: 'same', quote: 'Say which claims were not checked, always.' },
            { id: 'd3', meaning: 'new' },
          ],
        }),
        listOnly,
        texts,
      );
    assert.deepEqual(parsed.operation === 'meaning' && parsed.items.map(i => [i.meaning, i.quoteVerified]), [
      ['weaker', true],
      ['same', true],
      ['unclear', true],
    ]);
    assert.throws(() => resolveOperation(store, { ...request, diff: { ...diff, leftHash: '0'.repeat(64) } }), /đã cũ/);
    assert.throws(() => resolveOperation(store, { ...request, diff: { ...diff, factIds: ['d99'] } }), /không tồn tại/);
    const log = new ChangelogStore(store),
      change = log.record({ ...diff, workspaceId: two.id });
    assert.equal(log.resolve(change).available, true);
    assert.equal(log.changes(two.id).length, 1);
    assert.equal(log.changes(one.id).length, 0);
    assert.throws(() => log.record({ ...diff, workspaceId: one.id }), /không thuộc workspace/);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
