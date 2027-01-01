import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { drawer, closeDrawer } from './graph-helpers';

test(
  'Workspace Electron: compact icons and a full-height resize edge retain width when the drawer reopens',
  { timeout: 60000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-workspace-electron-'));
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PROMPT_MANAGER_USER_DATA: path.join(directory, 'profile'),
      GEMINI_API_KEY: '',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const app = await electron.launch({ args: [path.resolve('.')], cwd: directory, env, timeout: 40000 });
    try {
      const page = await app.firstWindow();
      page.setDefaultTimeout(10000);
      await drawer(page, 'home');
      const panel = page.locator('.desk-drawer[data-drawer=home]');
      const before = (await panel.boundingBox())!,
        handle = panel.getByRole('separator'),
        h = (await handle.boundingBox())!;
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
      await page.mouse.down();
      await page.mouse.move(h.x + h.width / 2 + 140, h.y + h.height / 2, { steps: 10 });
      await page.mouse.up();
      await page.waitForFunction(
        expected => Math.abs(document.querySelector('.desk-drawer')!.getBoundingClientRect().width - expected) < 3,
        before.width + 140,
      );
      const after = (await panel.boundingBox())!;
      assert.ok(Math.abs(after.width - before.width - 140) < 3, JSON.stringify({ before, after, h }));
      assert.equal(await panel.locator('.drawer-content').evaluate(el => el.scrollWidth - el.clientWidth), 0);
      assert.ok(
        await panel.locator('.bubble').evaluateAll(icons =>
          icons.every(icon => {
            const b = icon.getBoundingClientRect(),
              card = icon.closest('button')!.getBoundingClientRect();
            return b.width <= 90 && b.right <= card.right;
          }),
        ),
      );
      await closeDrawer(page);
      await drawer(page, 'home');
      assert.ok(Math.abs((await panel.boundingBox())!.width - after.width) < 2);
      await panel.getByRole('separator').focus();
      await page.keyboard.press('Home');
      assert.ok((await panel.boundingBox())!.width < after.width);
      await page.screenshot({ path: '.cache/workspace-electron.png' });
    } finally {
      await app.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
