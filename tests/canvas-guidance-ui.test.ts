import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { drawer, moduleView } from './graph-helpers';

test(
  'the canvas names its rail buttons, describes each template and closes the drawer after one, and picks a trial provider from AI settings',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-canvas-guidance-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Rules\n');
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
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'advanced', area: 'agents' }));
      });
      const post = (route: string, data: unknown) =>
        page.request.post(`${base}${route}`, { data }).then(async r => {
          assert.ok(r.ok(), await r.text());
          return r.json();
        });
      await post('/api/ai/state', {
        providers: {
          custom: {
            enabled: true,
            baseUrl: 'http://127.0.0.1:9',
            apiKey: 'fixture-key',
            defaultModel: 'fixture-model',
          },
        },
      });
      await post('/api/local/workspaces', { rootPath: root });
      await page.goto(base);
      await page.locator('#rail').waitFor();

      // Each rail button shows its name, not only a symbol with a tooltip.
      const rail = await page.locator('#rail > button').allInnerTexts();
      for (const name of ['Module', 'Template', 'Tài liệu', 'Nhật ký', 'Cài đặt'])
        assert.ok(
          rail.some(t => t.includes(name)),
          `${name} in ${JSON.stringify(rail)}`,
        );
      assert.ok((await page.locator('#rail').boundingBox())!.width < 70);

      const templates = await drawer(page, 'templates');
      const testing = templates.locator('[data-template=testing]');
      assert.match(await testing.innerText(), /Chuẩn bị phiên thử/);
      assert.match(await testing.innerText(), /cấu hình chạy và tình huống nối vào Testing/);
      assert.match(await templates.locator('[data-template=quad]').innerText(), /phần bớt của A và phần thêm của B/);
      await testing.click();
      await page.locator('.desk-drawer').waitFor({ state: 'detached' });
      await moduleView(page, 'config').waitFor();

      const config = moduleView(page, 'config'),
        provider = config.getByLabel('Provider phiên thử', { exact: true }),
        model = config.getByLabel('Model phiên thử', { exact: true });
      // The CLI route offers the three tools a run can start, with their state.
      const cli = await provider.locator('option').allInnerTexts();
      assert.ok(cli.some(t => /^Codex CLI/.test(t)));
      assert.ok(cli.some(t => /^Claude Code/.test(t)));
      assert.ok(!cli.some(t => /Gemini CLI|Custom API/.test(t)), JSON.stringify(cli));
      assert.ok(cli.some(t => /chưa bật/.test(t)));
      // The API route offers the providers of AI settings and fills the model from the one chosen.
      await config.getByLabel('Tuyến thử', { exact: true }).selectOption('api');
      await provider.locator('option', { hasText: 'Custom API Endpoint' }).waitFor({ state: 'attached' });
      const api = await provider.locator('option').allInnerTexts();
      assert.ok(!api.some(t => /CLI|Claude Code/.test(t)), JSON.stringify(api));
      await provider.selectOption('custom');
      assert.equal(await model.inputValue(), 'fixture-model');
      await model.fill('my-model');
      await provider.selectOption('openai');
      assert.equal(await model.inputValue(), 'my-model', 'a model the person typed is kept');
      assert.match(await provider.locator('option:checked').innerText(), /chưa (bật|có key)/);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
