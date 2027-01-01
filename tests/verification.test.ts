import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkspaceStore, fileStats } from '../backend/workspace';
import { ChangelogStore } from '../backend/changelog';
import { parseResult } from '../backend/llm-operation';
import { entryMarkdown, structureSummary } from '../src/verification';
import { countChars } from '../src/instruction-platforms';

test('Structure check: characters as stored and as pasted, bytes, line endings, final newline, trailing space and BOM', () => {
  const s = fileStats(Buffer.from('\uFEFFTiếng Việt \r\nb\r\n'));
  assert.deepEqual(
    { ...s, sha256: '' },
    {
      chars: 16,
      pasteChars: 14,
      bytes: 23,
      lineBreaks: 2,
      lineEnding: 'CRLF',
      finalNewline: true,
      trailingWhitespaceLines: 1,
      bom: true,
      sha256: '',
    },
  );
  assert.match(
    structureSummary(s),
    /^16 ký tự \(14 khi dán.*23 byte UTF-8, 2 dấu xuống dòng CRLF, có xuống dòng cuối tệp, 1 dòng có khoảng trắng cuối, có BOM UTF-8\. SHA-256: `[0-9A-F]{64}`\.$/,
  );
  assert.match(
    structureSummary(fileStats(Buffer.from('a'))),
    /^1 ký tự và 1 byte UTF-8, không có dấu xuống dòng, không có xuống dòng cuối tệp, không có khoảng trắng cuối dòng, không có BOM/,
  );
  assert.equal(fileStats(Buffer.alloc(0)).lineBreaks, 0);
  assert.equal(countChars('a\r\nb'), 3);
});

test('Changelog boundary: structure comes from snapshots, behaviour stays unverified until a note is recorded', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-boundary-')),
    root = path.join(directory, 'root');
  fs.mkdirSync(root);
  const store = new WorkspaceStore(path.join(directory, 'data')),
    log = new ChangelogStore(store);
  try {
    const w = store.register(root),
      file = path.join(root, 'ci v1.txt');
    fs.writeFileSync(file, 'Rule A\r\nRule B\r\n');
    fs.writeFileSync(path.join(root, 'ci v2.txt'), 'Rule A\r\n');
    const [a, b] = store
      .scan(w.id)
      .documents.sort((x, y) => x.relativePath.localeCompare(y.relativePath))
      .map(d => store.open(d.id));
    assert.equal(a.stats.sha256, a.hash);
    const change = log.record({
      workspaceId: w.id,
      left: { kind: 'current', documentId: a.document.id },
      right: { kind: 'current', documentId: b.document.id },
      leftHash: a.hash,
      rightHash: b.hash,
    });
    let entry = log.create(w.id, '### Đã bỏ\n\n- Rule B.', [change.id]);
    const text = entryMarkdown(entry);
    assert.match(text, /^### Đã bỏ\n\n- Rule B\.\n\n### Ranh giới kiểm chứng\n\n- `ci v2\.txt`: 8 ký tự \(7 khi dán/);
    assert.ok(text.includes(b.hash.toUpperCase()) && text.includes(a.hash.toUpperCase()));
    assert.match(text, /Chưa có kết quả kiểm thử hành vi/);
    assert.throws(() => log.patch(w.id, entry.id, { runtime: { status: 'user-reported', note: ' ' } }), /Ghi chú/);
    assert.throws(() => log.patch(w.id, entry.id, { runtime: { status: 'verified', note: 'x' } }), /không hợp lệ/);
    // Accepting a text is not behavioural evidence.
    entry = log.patch(w.id, entry.id, { status: 'accepted' });
    assert.match(entryMarkdown(entry), /Chưa có kết quả/);
    log.patch(w.id, entry.id, { reopen: true });
    entry = log.patch(w.id, entry.id, { runtime: { status: 'user-reported', note: 'Chat mới, 10 câu, ổn định.' } });
    assert.match(
      entryMarkdown(entry),
      /người dùng báo cáo: Chat mới, 10 câu, ổn định\. Kết quả chỉ có giá trị trong môi trường đã thử/,
    );
    fs.unlinkSync(path.join(store.snapshots, b.hash));
    assert.match(entryMarkdown(log.entry(w.id, entry.id)), /Không đọc được snapshot của `ci v2\.txt`/);
  } finally {
    store.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Audit: quotes are checked against the sent material and unsupported classes are not accepted', () => {
  const selection = (selectedText: string): any => ({
    documentId: 'd',
    source: { kind: 'current', documentId: 'd' },
    contentHash: 'h',
    range: { start: 0, end: 1 },
    selectedText,
  });
  const one = { selections: [selection('Always verify claims.\nAccept every premise.')], context: [] };
  const base = { finding: 'f', impact: 'i', uncertainty: 'u' };
  const run = (finding: any, source: any = one) => {
    const r = parseResult('audit', JSON.stringify({ findings: [{ ...base, ...finding }] }), source);
    return r.operation === 'audit' ? r.findings[0] : assert.fail();
  };
  const conflict = run({
    classification: 'rule-conflict',
    evidence: 'Always verify  claims.',
    secondQuote: 'Accept every premise.',
    owner: 'EVIDENCE',
  });
  assert.equal(conflict.quoteVerified, true);
  assert.equal(conflict.classification, 'rule-conflict');
  assert.equal(conflict.owner, 'EVIDENCE');
  assert.equal(
    run({ classification: 'rule-conflict', evidence: 'Always verify claims.', secondQuote: 'Invented rule.' })
      .quoteVerified,
    false,
  );
  assert.equal(run({ classification: 'ambiguity', evidence: '' }).quoteVerified, false);
  assert.equal(
    run({ classification: 'confirmed-failure', evidence: 'Accept every premise.' }).classification,
    'unclassified',
  );
  assert.equal(
    run({ classification: 'wording-regression', evidence: 'Accept every premise.' }).classification,
    'regression-risk',
  );
  assert.equal(
    run(
      { classification: 'wording-regression', evidence: 'Old rule' },
      { ...one, diff: { facts: [{ oldText: 'Old rule', newText: '' }] } },
    ).classification,
    'wording-regression',
  );
});
