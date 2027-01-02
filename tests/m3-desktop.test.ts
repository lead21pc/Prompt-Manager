import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { addFolder, goTab, classicCompareNow } from './ui-helpers';
import { m3Flow, m3Provider } from './m3-workflow';

test(
  'M3 Electron production: full manual/LLM flow and accepted evidence after actual app restart',
  { timeout: 120000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m3-electron-')),
      root = path.join(dir, 'corpus');
    fs.mkdirSync(root);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PROMPT_MANAGER_USER_DATA: path.join(dir, 'data'),
      GEMINI_API_KEY: '',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const provider = await m3Provider();
    let app: Awaited<ReturnType<typeof electron.launch>> | undefined;
    try {
      app = await electron.launch({ args: [path.resolve('.')], env, cwd: os.tmpdir(), timeout: 40000 });
      const page = await app.firstWindow();
      await page.locator('#rail').waitFor();
      await classicCompareNow(page);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await m3Flow(page, 'http://127.0.0.1:43128', root, provider.baseUrl);
      assert.deepEqual(errors, []);
      await app.close();
      app = undefined;
      app = await electron.launch({ args: [path.resolve('.')], env, cwd: os.tmpdir(), timeout: 40000 });
      const reopened = await app.firstWindow();
      await goTab(reopened, 'log');
      const entries = reopened.getByTestId('changelog-entry');
      await entries.nth(1).waitFor();
      assert.equal(await entries.getByText('Đã duyệt', { exact: true }).count(), 2);
      for (const summary of await entries.locator('summary').filter({ hasText: 'Xem evidence' }).all())
        await summary.click();
      assert.match(await entries.first().innerText(), /authority/);
      assert.equal(
        fs.readFileSync(path.join(dir, 'data', 'desktop.log'), 'utf8').includes('m3-fixture-key-only'),
        false,
      );
    } finally {
      await app?.close();
      await provider.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);

test(
  'Electron regex: the production window permits the worker and remains usable after its deadline',
  { timeout: 30000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-regex-electron-')),
      root = path.join(dir, 'corpus');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'slow.checks.md'), '# Slow\n## Slow\nMust have: /^a*a*a*a*b$/');
    fs.writeFileSync(path.join(root, 'safe.checks.md'), '# Safe\n## Safe\nMust have: /^a+!$/');
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PROMPT_MANAGER_USER_DATA: path.join(dir, 'data'),
      GEMINI_API_KEY: '',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    let app: Awaited<ReturnType<typeof electron.launch>> | undefined;
    try {
      app = await electron.launch({ args: [path.resolve('.')], env, cwd: os.tmpdir(), timeout: 20000 });
      const page = await app.firstWindow();
      page.setDefaultTimeout(8000);
      await page.locator('#rail').waitFor();
      await addFolder(page, root);
      await goTab(page, 'audit');
      await page.getByLabel('Dán prompt cần kiểm tra').fill('a'.repeat(2000) + '!');
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      const sets = page.getByRole('group', { name: 'Bộ câu hỏi' }).first(),
        hand = page.getByRole('region', { name: 'Tự kiểm tra', exact: true });
      await sets.getByLabel('Bộ câu hỏi').selectOption({ label: 'slow.checks.md' });
      await hand.getByRole('alert').filter({ hasText: 'Phép soát regex mất quá nhiều thời gian' }).waitFor();
      await sets.getByLabel('Bộ câu hỏi').selectOption({ label: 'safe.checks.md' });
      await hand.locator('.scan').waitFor();
      assert.match(await hand.locator('.scan').innerText(), /dòng 1/);
      assert.equal(await hand.getByRole('alert').count(), 0);
    } finally {
      await app?.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
