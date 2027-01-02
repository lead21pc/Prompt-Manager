import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import type { ElectronApplication, Page } from 'playwright';
import { addModule, closeDrawer, drawer, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';

test(
  'new Simple and Advanced boards, separate saved graphs and unsaved files recover across a complete Electron restart',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-new-boards-electron-')),
      profile = path.join(directory, 'profile');
    const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: profile, GEMINI_API_KEY: '' };
    delete env.ELECTRON_RUN_AS_NODE;
    const launch = () => electron.launch({ args: [path.resolve('.')], cwd: directory, env, timeout: 40000 });
    let app: ElectronApplication | undefined;
    const mode = async (page: Page, name: string) => {
      await page
        .getByRole('group', { name: /^(Giao diện làm việc|Workbench)$/ })
        .getByRole('button', { name, exact: true })
        .click();
      await page.locator(`#pm[data-workbench=${name.toLowerCase()}]`).waitFor();
    };
    const create = async (page: Page, name: string) => {
      await page.getByRole('button', { name: 'Tạo board mới', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Tên board', { exact: true }).fill(name);
      const created = page.waitForResponse(
        r => r.request().method() === 'POST' && r.url().endsWith('/api/local/boards'),
      );
      await dialog.getByRole('button', { name: 'Tạo và mở', exact: true }).click();
      const w = await (await created).json();
      await dialog.waitFor({ state: 'detached' });
      return w;
    };
    const write = async (page: Page, text: string) => {
      await page.locator('input[aria-label="Tên file mới"]:visible').first().fill('prompt.md');
      await page.getByRole('button', { name: 'Tạo file', exact: true }).click();
      const written = page.waitForResponse(
        r => r.request().method() === 'PUT' && /\/documents\/[^/]+\/draft$/.test(r.url()),
      );
      await page.locator('textarea[data-document]').fill(text);
      assert.ok((await written).ok());
    };
    try {
      app = await launch();
      let page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.locator('#pm[data-workbench=simple]').waitFor();
      const a = await create(page, 'Simple restart board');
      assert.equal(
        await page.locator('#pm').getAttribute('data-workbench'),
        'simple',
        'creating the first board must preserve the chosen Simple workbench',
      );
      await write(page, 'Unsaved A survives restart.');
      await mode(page, 'Advanced');
      const sourceA = await addModule(page, 'source');
      await moduleView(page, sourceA).locator('textarea').fill('Saved source A.');
      await saveBoard(page);
      const b = await create(page, 'Advanced restart board');
      await page.waitForFunction(() => document.querySelector('.studio-status')?.textContent?.includes('0 module'));
      const sourceB = await addModule(page, 'source');
      await moduleView(page, sourceB).locator('textarea').fill('Saved source B.');
      await saveBoard(page);
      await mode(page, 'Simple');
      await write(page, 'Unsaved B survives restart.');
      await app.close();
      app = await launch();
      page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      page.on('pageerror', e => errors.push(e.message));
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      await page.locator('#pm[data-workbench=simple]').waitFor();
      const text = page.locator('textarea[data-document]');
      await text.waitFor();
      assert.equal(await text.inputValue(), 'Unsaved B survives restart.');
      await mode(page, 'Advanced');
      await moduleView(page, sourceB).locator('textarea').waitFor();
      assert.equal(await moduleView(page, sourceB).locator('textarea').inputValue(), 'Saved source B.');
      assert.equal(await page.locator('[data-node-instance]').count(), 1);
      await drawer(page, 'files');
      await page.locator('select[aria-label="Workspace đã đăng ký"]:visible').first().selectOption(a.id);
      await closeDrawer(page);
      // Both boards call their first source module "source", so board B's module stays on screen until board A has loaded.
      assert.equal(sourceA, sourceB);
      await page.waitForFunction(
        id =>
          (document.querySelector(`[data-node-instance="${id}"] textarea`) as HTMLTextAreaElement | null)?.value ===
          'Saved source A.',
        sourceA,
      );
      assert.equal(await page.locator('[data-node-instance]').count(), 1);
      await mode(page, 'Simple');
      await page.getByRole('button', { name: /prompt.md markdown/ }).click();
      assert.equal(await text.inputValue(), 'Unsaved A survives restart.');
      for (const w of [a, b]) {
        assert.equal(fs.existsSync(w.rootPath), true);
        assert.equal(fs.readFileSync(path.join(w.rootPath, 'prompt.md'), 'utf8'), '');
      }
      assert.deepEqual(errors, []);
      await page.screenshot({ path: '.cache/board-audit-electron.png' });
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
