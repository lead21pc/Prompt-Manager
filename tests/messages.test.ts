import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isKnown, translate } from '../src/messages';
import { DEFAULTS, fitScale, readSettings } from '../src/settings';

/** Every message literal the workspace server can send, with each ${...} replaced by a sample value. */
function serverMessages() {
  const found: string[] = [];
  for (const file of fs.readdirSync('backend').filter(f => f.endsWith('.ts'))) {
    const source = fs.readFileSync(`backend/${file}`, 'utf8');
    for (const pattern of [
      /(?:new (?:Workspace)?Error|invalid|fail)\((['"`])(.*?)\1[,)]/g,
      /(?:error: |TRUNCATED_ERROR = |: )(['"`])([^'"`]*[a-zà-ỹ]\.(?: \$\{error\.message\})?)\1/g,
    ])
      for (const match of source.matchAll(pattern)) if (match[2]) found.push(match[2].replace(/\$\{[^}]*\}/g, 'x1'));
    for (const match of source.matchAll(/(?:required|choice)\((?:.*?), '([^']+)'(?:, \d+)?\)/g))
      found.push(`${match[1]} không hợp lệ.`);
  }
  // Caught inside persistence.ts and replaced by 'Database corrupt or invalid'; it never reaches the window.
  return [...new Set(found)].filter(m => m !== 'Invalid database shape');
}
test('every server message has a Vietnamese and an English version', () => {
  const messages = serverMessages();
  assert.ok(messages.length > 75, `only ${messages.length} messages found`);
  assert.deepEqual(
    messages.filter(m => !isKnown(m)),
    [],
  );
  for (const m of messages) {
    assert.doesNotMatch(translate(m, 'en'), /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i, m);
    assert.equal(translate(translate(m, 'en'), 'vi'), translate(m, 'vi'), m);
  }
});
test('translation keeps values, file paths and unknown details', () => {
  assert.equal(
    translate('Phiên bản v9.1 đã có trong hồ sơ này.', 'en'),
    'Version v9.1 already exists for this target.',
  );
  assert.equal(translate('Provider openai returned HTTP 401.', 'vi'), 'Provider openai trả về HTTP 401.');
  assert.equal(translate('a: b/ci.md: Snapshot hỏng.', 'en'), 'a: b/ci.md: The snapshot is damaged.');
  assert.equal(
    translate(
      'Không mở được SQLite/metadata; không reset dữ liệu. Schema mới hơn phiên bản ứng dụng; từ chối ghi.',
      'en',
    ),
    'Could not open the SQLite database or metadata; nothing was reset. The database was written by a newer version of the app; refusing to write.',
  );
  for (const lang of ['vi', 'en'] as const)
    assert.equal(translate('ENOENT: no such file, open "x"', lang), 'ENOENT: no such file, open "x"');
  assert.notEqual(translate('Failed to fetch', 'en'), 'Failed to fetch');
  assert.match(translate('Failed to fetch', 'vi'), /Không kết nối/);
});
test('stored settings: damaged values fall back one by one and a hidden tab is never the open tab', () => {
  for (const raw of ['{', '[]', '7', 'null']) assert.deepEqual(readSettings(raw), DEFAULTS);
  // A first run shows the details; a saved choice, or damaged storage, keeps the default off.
  for (const raw of [null, '']) assert.deepEqual(readSettings(raw), { ...DEFAULTS, adv: true });
  assert.equal(readSettings(JSON.stringify({ tab: 'diff' })).adv, false);
  const s = readSettings(
    JSON.stringify({
      lang: 'en',
      del: 'red;x',
      strength: 900,
      fontSize: 18,
      hide: ['diff', 'edit'],
      brand: 'moss',
      scale: 1.25,
      extra: 1,
    }),
  );
  assert.deepEqual(s, { ...DEFAULTS, lang: 'en', fontSize: 18, brand: 'moss', scale: 1.25 });
  assert.equal(readSettings(JSON.stringify({ tab: 'diff', hide: ['diff'] })).tab, 'edit');
});
test('interface scale follows the window: unchanged on laptops, larger on big screens, capped', () => {
  assert.deepEqual(
    [
      [960, 640],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
      [3440, 1440],
      [3840, 2160],
      [7680, 4320],
    ].map(([w, h]) => fitScale(w, h)),
    [1, 1, 1.15, 1.5, 1.6, 2.25, 2.4],
  );
});

test('workbench settings preserve old canvas profiles and separate presentation choices from details', () => {
  assert.equal(readSettings(null).workbench, 'simple');
  const legacy = readSettings(JSON.stringify({ tab: 'diff', files: false, adv: true }));
  assert.equal(legacy.workbench, 'advanced');
  assert.equal(legacy.advancedTab, 'diff');
  assert.equal(legacy.advancedFiles, false);
  assert.equal(legacy.adv, true);
  const simple = readSettings(
    JSON.stringify({
      workbench: 'simple',
      simpleTab: 'ver',
      advancedTab: 'audit',
      simpleFiles: true,
      advancedFiles: false,
      startupWorkbench: 'last',
      adv: false,
    }),
  );
  assert.equal(simple.tab, 'ver');
  assert.equal(simple.advancedTab, 'audit');
  assert.equal(simple.files, true);
  assert.equal(simple.advancedFiles, false);
  assert.equal(simple.adv, false);
  const damaged = readSettings(
    JSON.stringify({ workbench: 'broken', startupWorkbench: 'unknown', simpleTab: 5, advancedFiles: 'yes' }),
  );
  assert.deepEqual(damaged, DEFAULTS);
});
