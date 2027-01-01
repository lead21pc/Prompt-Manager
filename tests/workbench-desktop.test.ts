import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import type { ElectronApplication, Page } from 'playwright';
import { WorkspaceStore } from '../backend/workspace';
import { addModule, drawer, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';

test(
  'integrated workbench Electron restores each document, shared drafts, saved canvas forms, language and release identity after restart',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-integrated-electron-')),
      profile = path.join(directory, 'profile'),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'a.md'), 'Original A.');
    fs.writeFileSync(path.join(root, 'b.md'), 'Original B.');
    const store = new WorkspaceStore(path.join(profile, 'workspace'));
    let b = '';
    try {
      const workspace = store.register(root);
      b = store.scan(workspace.id).documents.find(d => d.relativePath === 'b.md')!.id;
    } finally {
      store.close();
    }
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
      await page.locator('#rail [data-tab=edit]').click();
      await page.getByRole('button', { name: /a.md markdown/ }).click();
      let saved = page.waitForResponse(
        r => r.request().method() === 'PUT' && /\/documents\/[^/]+\/draft$/.test(r.url()),
      );
      await page.locator('textarea[data-document]').fill('Unsaved Simple A.');
      assert.ok((await saved).ok());
      await mode(page, 'Advanced');
      const editor = await addModule(page, 'editor');
      await moduleView(page, editor).getByLabel('Tài liệu module', { exact: true }).selectOption(b);
      saved = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith(`/documents/${b}/draft`));
      await moduleView(page, editor).locator('textarea[data-document]').fill('Unsaved Advanced B.');
      assert.ok((await saved).ok());
      const config = await addModule(page, 'config');
      await moduleView(page, config)
        .getByLabel('Tên cấu hình', { exact: true })
        .fill('Configuration retained in saved canvas');
      await saveBoard(page);
      await mode(page, 'Simple');
      assert.equal(await page.locator('textarea[data-document]').inputValue(), 'Unsaved Simple A.');
      await page.getByRole('button', { name: 'English', exact: true }).click();
      assert.equal(await app.evaluate(({ app }) => app.getVersion()), '0.6.0');
      await app.close();
      app = await launch();
      page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      page.on('pageerror', e => errors.push(e.message));
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      await page.locator('#pm[data-workbench=simple]').waitFor();
      await page.getByLabel('Document text', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Document text', { exact: true }).inputValue(), 'Unsaved Simple A.');
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      await mode(page, 'Advanced');
      await moduleView(page, editor).locator('textarea[data-document]').waitFor();
      assert.equal(
        await moduleView(page, editor).locator('textarea[data-document]').inputValue(),
        'Unsaved Advanced B.',
      );
      assert.equal(
        await moduleView(page, config).getByLabel('Configuration name', { exact: true }).inputValue(),
        'Configuration retained in saved canvas',
      );
      await drawer(page, 'set');
      await page.getByTestId('running-version').filter({ hasText: '0.6.0' }).waitFor();
      assert.equal(fs.readFileSync(path.join(root, 'a.md'), 'utf8'), 'Original A.');
      assert.equal(fs.readFileSync(path.join(root, 'b.md'), 'utf8'), 'Original B.');
      assert.deepEqual(errors, []);
      await page.screenshot({ path: '.cache/workbench-alpha2-electron.png' });
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
