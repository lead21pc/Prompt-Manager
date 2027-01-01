import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { _electron as electron } from 'playwright';
import { addFolder, goTab } from './ui-helpers';

const repo = path.resolve('.');

test(
  'plugin desktop: the sample plugin runs in its frame under the window policy, and a frame that tries to leave is stopped by the window',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-plugin-desktop-')),
      root = path.join(directory, 'rules'),
      leaving = path.join(directory, 'leaving');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'core.md'), '# Scope\n## Tests\n');
    // It moves its own frame to an outside address, and asks for an outside picture and a page through WebSocket.
    // Stands for any host outside the app: it counts what reaches it.
    const hits: string[] = [],
      outsideHost = http.createServer((req, res) => {
        hits.push(req.url || '');
        res.end('outside');
      });
    await new Promise<void>(r => outsideHost.listen(0, '127.0.0.1', r));
    const away = `127.0.0.1:${(outsideHost.address() as any).port}`;
    fs.mkdirSync(leaving);
    fs.writeFileSync(
      path.join(leaving, 'plugin.json'),
      JSON.stringify({
        id: 'leaving',
        name: 'Leaving',
        version: '1.0.0',
        entry: 'index.html',
        permissions: [],
        contributes: { panel: { title: 'Leaving' } },
      }),
    );
    fs.writeFileSync(
      path.join(leaving, 'index.html'),
      `<p id="state">here</p><script>
    try { new WebSocket('ws://${away}/socket'); } catch {}
    setTimeout(() => { location.href = 'http://${away}/?sent=1'; }, 300);</script>`,
    );
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PROMPT_MANAGER_USER_DATA: path.join(directory, 'data'),
      GEMINI_API_KEY: '',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const app = await electron.launch({ args: [repo], env, cwd: os.tmpdir(), timeout: 40000 });
    try {
      const page = await app.firstWindow();
      await page.locator('#rail').waitFor();
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const outside: string[] = [];
      await app.evaluate(({ session }) => {
        (globalThis as any).seen = [];
        session.defaultSession.webRequest.onCompleted(d => (globalThis as any).seen.push(d.url));
      });
      await addFolder(page, root);
      await goTab(page, 'set');
      const box = page.getByRole('region', { name: 'Plugin', exact: true }),
        card = box.getByRole('article', { name: 'Dàn ý và soát' });
      // The app found the sample next to its own files.
      await box.getByRole('button', { name: 'Thêm plugin mẫu' }).click();
      await card.waitFor();
      await card.getByRole('switch').click();
      await card.getByRole('switch', { checked: true }).waitFor();
      await card.getByRole('checkbox', { name: /Đọc file đang mở/ }).click();
      await card.getByRole('checkbox', { name: /Đọc file đang mở/, checked: true }).waitFor();
      await box.getByLabel('Thư mục plugin').fill(leaving);
      await box.getByRole('button', { name: 'Thêm plugin', exact: true }).click();
      const other = box.getByRole('article', { name: 'Leaving' });
      await other.getByRole('switch').click();
      await other.getByRole('switch', { checked: true }).waitFor();
      await goTab(page, 'edit');
      await page.getByRole('button', { name: /core\.md markdown/ }).click();
      // Inline scripts run in the frame although the window's own policy forbids them for the window.
      await page
        .frameLocator('iframe[title="Dàn ý của file · plugin"]')
        .getByText(/2\s*tiêu đề/)
        .waitFor();
      await page.waitForTimeout(1500);
      // The move and the socket were refused before they left: nothing reached the outside host, and the frame shows an error page instead of its answer.
      assert.deepEqual(hits, []);
      assert.ok(
        page.frames().some(f => f.url() === 'chrome-error://chromewebdata/'),
        'the frame tried to leave',
      );
      assert.ok(!page.frames().some(f => f.url().includes(away)));
      outside.push(
        ...(await app.evaluate(() => (globalThis as any).seen as string[])).filter(
          u => !u.startsWith('http://127.0.0.1:43128/') && !/^(devtools|data|blob):/.test(u),
        ),
      );
      assert.deepEqual(outside, []);
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
      outsideHost.close();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
