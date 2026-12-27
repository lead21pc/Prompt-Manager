import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { goTab, classicCompareNow } from './ui-helpers';
import { m3Flow, m3Provider } from './m3-workflow';

test('M3 Electron production: full manual/LLM flow and accepted evidence after actual app restart', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m3-electron-')), root = path.join(dir, 'corpus'); fs.mkdirSync(root);
  const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: path.join(dir, 'data'), GEMINI_API_KEY: '' }; delete env.ELECTRON_RUN_AS_NODE;
  const provider = await m3Provider(); let app: Awaited<ReturnType<typeof electron.launch>> | undefined;
  try {
    app = await electron.launch({ args: [path.resolve('.')], env, cwd: os.tmpdir(), timeout: 40000 });
    const page = await app.firstWindow(); await page.getByRole('button', { name: 'Mở workspace…', exact: true }).waitFor(); await classicCompareNow(page);
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message)); await m3Flow(page, 'http://127.0.0.1:43127', root, provider.baseUrl); assert.deepEqual(errors, []);
    await app.close(); app = undefined;
    app = await electron.launch({ args: [path.resolve('.')], env, cwd: os.tmpdir(), timeout: 40000 });
    const reopened = await app.firstWindow(); await goTab(reopened, 'log'); const entries = reopened.getByTestId('changelog-entry'); await entries.nth(1).waitFor();
    assert.equal(await entries.getByText('Đã duyệt', { exact: true }).count(), 2);
    for (const summary of await entries.locator('summary').filter({ hasText: 'Xem evidence' }).all()) await summary.click(); assert.match(await entries.first().innerText(), /authority/);
    assert.equal(fs.readFileSync(path.join(dir, 'data', 'desktop.log'), 'utf8').includes('m3-fixture-key-only'), false);
  } finally { await app?.close(); await provider.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
