import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import type { ElectronApplication } from 'playwright';
import { WorkspaceStore } from '../backend/workspace';
import { closeDrawer, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';

test(
  'first friction package Electron: Space picker, typed destination, summary and wires survive process restart',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-first-electron-')),
      profile = path.join(directory, 'profile'),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'AGENTS.md');
    fs.writeFileSync(file, '\uFEFFKeep this file.\r\n');
    const seed = new WorkspaceStore(path.join(profile, 'workspace'));
    let docId = '';
    try {
      const w = seed.register(root);
      docId = seed.scan(w.id).documents[0].id;
    } finally {
      seed.close();
    }
    const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: profile, GEMINI_API_KEY: '' };
    delete env.ELECTRON_RUN_AS_NODE;
    const launch = () => electron.launch({ args: [path.resolve('.')], cwd: directory, env, timeout: 40000 });
    let app: ElectronApplication | undefined;
    try {
      app = await launch();
      let page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      await page.locator('#rail').waitFor();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await closeDrawer(page);
      await page
        .getByRole('group', { name: 'Giao diện làm việc', exact: true })
        .getByRole('button', { name: 'Advanced', exact: true })
        .click();
      // Simple shows no board, so the wait above passes before the board has loaded; the board ignores input until it has.
      await page.waitForFunction(
        () => !!document.querySelector('.studio-work') && !document.querySelector('.studio-work[inert]'),
      );
      await page.mouse.click(180, 180);
      await page.keyboard.press('Space');
      let menu = page.getByRole('dialog');
      await menu.getByRole('combobox').fill('Nguồn');
      await page.keyboard.press('Enter');
      await moduleView(page, 'source')
        .getByLabel(/^Nguồn canvas/)
        .selectOption(docId);
      const handle = (await page.locator('.react-flow__node[data-id=source] [data-direction=source]').boundingBox())!;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(900, 250, { steps: 12 });
      await page.mouse.up();
      menu = page.getByRole('dialog');
      await menu.getByRole('option', { name: 'So sánh · A · đầy đủ', exact: true }).click();
      await page
        .locator('.react-flow__node[data-id=diff] [data-summary-port=A]')
        .getByText(/AGENTS.md.*file đã lưu/)
        .waitFor();
      await saveBoard(page);
      await page.evaluate(() => localStorage.clear());
      await app.close();
      app = await launch();
      page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      await page
        .locator('.react-flow__node[data-id=diff] [data-summary-port=A]')
        .getByText(/AGENTS.md.*file đã lưu/)
        .waitFor();
      assert.equal(await page.locator('.react-flow__edge').count(), 1);
      assert.equal(await page.getByRole('dialog').count(), 0);
      assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFFKeep this file.\r\n');
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
