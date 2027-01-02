import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

test(
  'the editor shows what the draft changes before saving, Ctrl+S saves the file, and Ctrl+S on the board saves the canvas',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-unsaved-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'AGENTS.md');
    fs.writeFileSync(file, '# Rules\nNever push to main.\n');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { startServer, localWorkspaceApi } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`,
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
      await context.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'simple', area: 'agents', tab: 'home' }));
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const workspace = await page.request
        .post(`${base}/api/local/workspaces`, { data: { rootPath: root } })
        .then(r => r.json());
      await page.goto(base);
      await page.locator('[data-workbench=simple]').waitFor();
      await page.locator('#rail [data-tab=edit]').click();
      await page.getByRole('button', { name: /AGENTS.md markdown/ }).click();
      const editor = page.locator('textarea[data-document]'),
        changes = page.getByRole('button', { name: 'Thay đổi chưa lưu', exact: true });
      await editor.waitFor();
      assert.equal(await changes.count(), 0, 'a saved file has no unsaved changes to show');

      await editor.fill('# Rules\nNever push to main.\nAsk before deleting files.\n');
      await changes.click();
      assert.equal(await changes.getAttribute('aria-pressed'), 'true');
      const panel = page.getByRole('region', { name: 'Thay đổi chưa lưu' });
      await panel.getByTestId('physical-diff').waitFor();
      assert.match(await panel.innerText(), /Ask before deleting files\./);
      assert.match(await panel.innerText(), /File đã mở/);

      // The comparison follows the draft as it is typed.
      await editor.fill('# Rules\nNever push to main.\nAsk before renaming files.\n');
      await panel.getByText(/Ask before renaming files\./).waitFor();
      assert.equal(fs.readFileSync(file, 'utf8'), '# Rules\nNever push to main.\n', 'showing changes writes nothing');

      await editor.press('Control+s');
      await page.getByRole('status').filter({ hasText: 'Đã lưu file và xác nhận revision.' }).waitFor();
      assert.equal(fs.readFileSync(file, 'utf8'), '# Rules\nNever push to main.\nAsk before renaming files.\n');
      await changes.waitFor({ state: 'detached' });
      assert.equal(await panel.count(), 0);

      // On the board, Ctrl+S saves the canvas; inside a document editor it saves the file only.
      await page.getByRole('button', { name: 'Mở trong Advanced', exact: true }).click();
      await page.locator('#rail').waitFor();
      await page.locator('.react-flow__pane').click({ position: { x: 1200, y: 300 } });
      const canvasSaved = page.waitForResponse(
        r => r.request().method() === 'PUT' && /\/studio\/canvas$/.test(r.url()),
      );
      await page.keyboard.press('Control+s');
      assert.ok((await canvasSaved).ok());
      const studio = await page.request.get(`${base}/api/local/workspaces/${workspace.id}/studio`).then(r => r.json());
      assert.ok(studio.canvas?.revision >= 1);

      const canvasEditor = page.locator('[data-node-instance] textarea[data-document]').first();
      {
        let canvasPuts = 0;
        page.on('request', r => {
          if (r.method() === 'PUT' && /\/studio\/canvas$/.test(r.url())) canvasPuts++;
        });
        await canvasEditor.fill('# Rules\nNever push to main.\n');
        await canvasEditor.press('Control+s');
        await page.getByRole('status').filter({ hasText: 'Đã lưu file và xác nhận revision.' }).waitFor();
        assert.equal(fs.readFileSync(file, 'utf8'), '# Rules\nNever push to main.\n');
        assert.equal(canvasPuts, 0, 'Ctrl+S in a document editor does not also save the canvas');
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
