import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHECKS_TEMPLATE, isCheckFile, parseChecks, scanCheck, slowRegex } from '../src/check-sets';
import { WorkspaceStore } from '../backend/workspace';
import { previewOperation } from '../backend/llm-operation';

test('a set of checks is read from plain text, in either language, and says what it could not use', () => {
  assert.deepEqual(
    [isCheckFile('a/My rules.checks.md'), isCheckFile('rules.md'), isCheckFile('x.CHECKS.txt')],
    [true, false, true],
  );
  const set = parseChecks(
    '# Mine\n<!-- note -->\n## Asks back\nLook: Find where it asks.\nAlso when unsure.\nMust have: ask, /don.t know/\n## Asks back\nMust not have: guaranteed | (oops, /(bad/\n- a bullet line\n',
  );
  assert.equal(set.name, 'Mine');
  assert.deepEqual(set.checks, [
    {
      id: 'asks-back',
      ask: 'Asks back',
      look: 'Find where it asks. Also when unsure.',
      must: ['ask', '/don.t know/'],
      never: [],
    },
    { id: 'asks-back-2', ask: 'Asks back', look: 'a bullet line', must: [], never: ['guaranteed', '(oops'] },
  ]);
  assert.deepEqual(set.problems, [
    ['“/(bad/” ở câu “Asks back” không phải regex hợp lệ.', '“/(bad/” under “Asks back” is not a valid regex.'],
  ]);
  assert.equal(parseChecks('Just text.').problems.length, 1);
  for (const template of CHECKS_TEMPLATE) {
    const t = parseChecks(template);
    assert.deepEqual([t.checks.length, t.problems], [2, []]);
  }
  // The app finds words by whole word and regex, line by line, and leaves the judging to the person.
  assert.deepEqual(
    scanCheck(
      { must: ['ask', '/don.t know/', 'cite'], never: ['task', 'Guaranteed'] },
      "Ask back.\nSay you don’t know, or don't know.\nNo task. GUARANTEED.",
    ),
    {
      found: [
        { word: 'ask', lines: [1] },
        { word: '/don.t know/', lines: [2] },
      ],
      missing: [],
      forbidden: [
        { word: 'task', lines: [3] },
        { word: 'Guaranteed', lines: [3] },
      ],
    },
  );
  // One wanted word is enough; with none of them, all are named.
  assert.deepEqual(scanCheck({ must: ['cite', 'source'], never: [] }, 'Answer.').missing, ['cite', 'source']);
});

test('an audit carries the person’s checks to the model as data, and nothing else may', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-checks-')),
    store = new WorkspaceStore(path.join(dir, 'data'));
  try {
    const text = 'Always answer.\n',
      selection = {
        documentId: '',
        source: { kind: 'text' as const, text },
        contentHash: store.comparisonSource({ kind: 'text', text }).provenance.contentHash,
        range: { start: 0, end: text.length },
        selectedText: text,
      };
    const checks = [{ ask: 'Asks back', look: '', must: ['ask'], never: [] }];
    const request = {
      contractVersion: 'm2-v1' as const,
      workspaceId: '',
      operation: 'audit' as const,
      selections: [selection],
      provider: 'anthropic',
      model: 'm',
      checks,
    };
    const sent = previewOperation(store, request);
    assert.deepEqual(JSON.parse(sent.content).checks, checks);
    assert.match(sent.system, /When checks are given/);
    assert.equal(JSON.parse(previewOperation(store, { ...request, checks: undefined }).content).checks, undefined);
    assert.throws(() => previewOperation(store, { ...request, operation: 'explain' }), /Bộ câu hỏi riêng/);
    assert.throws(
      () => previewOperation(store, { ...request, checks: [{ ...checks[0], must: [1] as any }] }),
      /Bộ câu hỏi riêng/,
    );
    assert.throws(() => previewOperation(store, { ...request, checks: Array(61).fill(checks[0]) }), /Bộ câu hỏi riêng/);
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('a shared set cannot freeze the window with a regular expression that takes exponential time', () => {
  for (const slow of ['(\\w+\\s?)+$', '(a+)+', '(a|b)*', '(a{2,})*', '(a+){2,}', '((a+))+', '(\\w)\\1'])
    assert.equal(slowRegex(slow), true, slow);
  for (const fine of ['\\b(never|always|must)\\b', 'don.t know', '[(]+x', '(ab)+', '\\(a+\\)+', '(?:a*)?', '((a)+)'])
    assert.equal(slowRegex(fine), false, fine);
  const set = parseChecks('# Shared\n## Question\nMust have: /(\\w+\\s?)+$/, ask\nMust not have: /(a|aa)+/');
  assert.deepEqual([set.checks[0].must, set.checks[0].never], [['ask'], []]);
  // A bar or a comma inside a regular expression belongs to it.
  assert.deepEqual(
    parseChecks('# S\n## Q\nMust have: /\\b(never|always)\\b/, /a{1,3}b/ | plain, two words').checks[0].must,
    ['/\\b(never|always)\\b/', '/a{1,3}b/', 'plain', 'two words'],
  );
  assert.equal(set.problems.length, 2);
  assert.match(set.problems[0][1], /is skipped: a repeated group/);
  const start = performance.now();
  scanCheck(set.checks[0], `${'a'.repeat(40)}!`);
  assert.ok(performance.now() - start < 100);
});
