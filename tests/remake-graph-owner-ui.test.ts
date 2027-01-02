import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { closeDrawer, drawer, focusModule, moduleView } from './graph-helpers';

test(
  'text graph owner: removing the entire board view preserves instance controllers, pending comparison, buffers and DOM across remount',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-owner-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'a.md'), 'Original.');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { app, startServer, localWorkspaceApi } = await import('../server'),
      bundle = path.join(directory, 'harness.js');
    await build({
      entryPoints: ['tests/remake-session-harness.tsx'],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      outfile: bundle,
      define: { 'process.env.NODE_ENV': '"development"' },
      logLevel: 'silent',
    });
    const css = fs.readdirSync('dist/assets').find(n => n.endsWith('.css'))!;
    app.get('/__graph_owner', (_req, res) =>
      res
        .type('html')
        .send(
          `<!doctype html><html><head><link rel="stylesheet" href="/assets/${css}"></head><body><div id="root"></div><script type="module" src="/__graph_owner.js"></script></body></html>`,
        ),
    );
    app.get('/__graph_owner.js', (_req, res) => res.type('js').sendFile(bundle));
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`,
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    let release = () => {};
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(12000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.request.post(`${base}/api/local/workspaces`, { data: { rootPath: root } });
      await page.goto(`${base}/__graph_owner`);
      await (await drawer(page, 'templates')).locator('[data-template=quad]').click();
      await closeDrawer(page);
      const sourceA = page
          .locator('[data-node-instance]')
          .filter({ has: page.getByLabel('Bản đầy đủ A', { exact: true }) }),
        sourceB = page
          .locator('[data-node-instance]')
          .filter({ has: page.getByLabel('Bản đầy đủ B', { exact: true }) });
      await focusModule(page, (await sourceA.getAttribute('data-node-instance'))!);
      const text = sourceA.getByRole('textbox');
      await text.fill('Shared.\nOld.\nFooter.');
      await text.evaluate(el => {
        (window as any).graphOwnerText = el;
      });
      await focusModule(page, (await sourceB.getAttribute('data-node-instance'))!);
      await sourceB.getByRole('textbox').fill('Shared.\nNew.\nFooter.');
      let started!: () => void;
      const held = new Promise<void>(r => {
          release = r;
        }),
        pending = new Promise<void>(r => {
          started = r;
        });
      await page.route('**/api/local/diff', async route => {
        started();
        await held;
        await route.continue();
      });
      const completed = page.waitForResponse(response => response.url().endsWith('/api/local/diff'));
      await focusModule(page, 'diff');
      await moduleView(page, 'diff').getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
      await pending;
      await page.getByRole('button', { name: 'toggle views', exact: true }).click();
      assert.equal(await page.locator('.graph-studio').count(), 0);
      release();
      await completed;
      await page.unroute('**/api/local/diff');
      await page.waitForTimeout(150);
      await page.getByRole('button', { name: 'toggle views', exact: true }).click();
      await moduleView(page, 'delta-a').getByTestId('delta-group').first().waitFor({ state: 'attached' });
      assert.match(await moduleView(page, 'delta-a').innerText(), /Old/);
      assert.match(await moduleView(page, 'delta-b').innerText(), /New/);
      await focusModule(page, (await sourceA.getAttribute('data-node-instance'))!);
      assert.equal(await text.evaluate(el => el === (window as any).graphOwnerText), true);
      assert.equal(await text.inputValue(), 'Shared.\nOld.\nFooter.');
      await page.getByRole('button', { name: 'remount layout', exact: true }).click();
      await focusModule(page, 'diff');
      assert.match(await moduleView(page, 'diff').innerText(), /Đã phân giải/);
      assert.equal(await text.evaluate(el => el === (window as any).graphOwnerText), true);
      assert.deepEqual(errors, []);
    } finally {
      release();
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
