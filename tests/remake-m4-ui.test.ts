import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, focusModule, moduleView } from './graph-helpers';
import { language, saveBoard } from './ui-helpers';

test(
  'M4 canvas: explicit installation, fresh trace, failed writes, independent modules, late responses, VI/EN and persistence',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m4-ui-')),
      root = path.join(directory, 'source'),
      installed = path.join(directory, 'Nơi cài');
    fs.mkdirSync(root);
    fs.mkdirSync(installed);
    const original = '\uFEFF# Rules\r\nKeep every rule.\r\n',
      file = path.join(installed, 'AGENTS.md'),
      config = path.join(installed, 'config.toml');
    fs.writeFileSync(path.join(root, 'AGENTS.md'), original);
    fs.writeFileSync(file, original);
    fs.writeFileSync(config, 'secret = "fixture-only"');
    const other = path.join(directory, 'other');
    fs.mkdirSync(other);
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
    let release = () => {};
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(12000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const post = async (route: string, data: unknown) => {
        const response = await page.request.post(base + '/api/local' + route, { data });
        assert.ok(response.ok(), await response.text());
        return response.json();
      };
      const w = await post('/workspaces', { rootPath: root }),
        w2 = await post('/workspaces', { rootPath: other, activate: false }),
        doc = (await post(`/workspaces/${w.id}/scan`, {})).documents[0];
      const register = (label: string) =>
        post('/versions', {
          workspaceId: w.id,
          target: 'agents-md#M4',
          status: 'active',
          suggestParents: false,
          items: [{ documentId: doc.id, expectedHash: doc.currentHash, label, kind: 'major' }],
        });
      await register('v1.0');
      await page.goto(base);
      await page.locator('#rail').waitFor();
      const id = await addModule(page, 'ver'),
        view = moduleView(page, id);
      await view.getByLabel('Khu module', { exact: true }).selectOption('agents');
      const panel = view.getByTestId('installation-panel');
      await panel.waitFor();
      await panel.getByLabel('Tên nơi cài đặt', { exact: true }).fill('Project on disk');
      await panel.getByLabel('Đường dẫn file đã cài', { exact: true }).fill(file);
      await panel.getByLabel('File cấu hình đi kèm', { exact: true }).fill(config);
      await page.route('**/installations', async route => {
        if (route.request().method() === 'POST')
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'fixture write failure' }),
          });
        else await route.continue();
      });
      await panel.getByRole('button', { name: 'Liên kết nơi cài đặt', exact: true }).click();
      await panel.getByRole('alert').filter({ hasText: 'fixture write failure' }).waitFor();
      assert.equal(await panel.getByLabel('Tên nơi cài đặt', { exact: true }).inputValue(), 'Project on disk');
      assert.equal(await panel.getByTestId('installation-binding').count(), 0);
      await page.unroute('**/installations');
      await panel.getByRole('button', { name: 'Liên kết nơi cài đặt', exact: true }).click();
      const binding = panel.getByTestId('installation-binding');
      await binding.waitFor();
      assert.equal(await panel.getByTestId('installation-trace').count(), 0);
      const check = () => panel.getByRole('button', { name: 'Đối chiếu và ghi trace', exact: true }).click();
      await check();
      await panel.getByTestId('installation-trace').filter({ hasText: 'Khớp byte với phiên bản' }).waitFor();
      fs.writeFileSync(file, original.replace(/\r\n/g, '\n'));
      fs.unlinkSync(config);
      await check();
      await panel.getByTestId('installation-trace').filter({ hasText: 'Lệch phiên bản dự kiến' }).waitFor();
      assert.match(await panel.getByTestId('installation-trace').first().innerText(), /Không tìm thấy file/);
      await saveBoard(page);
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await focusModule(page, id);
      assert.equal(await panel.getByTestId('installation-trace').count(), 2);
      assert.equal(await panel.getByTestId('installation-binding').count(), 1);
      const second = await addModule(page, 'ver'),
        secondView = moduleView(page, second);
      await secondView.getByLabel('Khu module', { exact: true }).selectOption('agents');
      await secondView.getByTestId('installation-binding').waitFor();
      assert.equal(await secondView.getByTestId('installation-trace').count(), 2);
      await secondView.getByLabel('Workspace module', { exact: true }).selectOption(w2.id);
      await secondView
        .getByText('Chọn một phiên bản để xem bản trước, core và ghi chú của nó.', { exact: true })
        .waitFor();
      assert.equal(await secondView.getByTestId('installation-panel').count(), 0);
      await focusModule(page, id);
      assert.equal(await panel.getByTestId('installation-trace').count(), 2);
      // A disk-read response is intentionally delayed while the owning workspace is removed from this module.
      let held!: () => void, delivered!: () => void;
      const pending = new Promise<void>(r => {
          held = r;
        }),
        gate = new Promise<void>(r => {
          release = r;
        }),
        done = new Promise<void>(r => {
          delivered = r;
        });
      await page.route('**/installations/*/trace', async route => {
        const response = await route.fetch();
        held();
        await gate;
        await route.fulfill({ response });
        delivered();
      });
      await check();
      await pending;
      await view.getByLabel('Workspace module', { exact: true }).selectOption(w2.id);
      release();
      await done;
      await page.unroute('**/installations/*/trace');
      await view.getByText('Chọn một phiên bản để xem bản trước, core và ghi chú của nó.', { exact: true }).waitFor();
      assert.equal(await view.getByTestId('installation-trace').count(), 0);
      await view.getByLabel('Workspace module', { exact: true }).selectOption(w.id);
      await panel.getByTestId('installation-binding').waitFor();
      assert.equal(await panel.getByTestId('installation-trace').count(), 3);
      await language(page, 'en');
      await focusModule(page, id);
      await panel.getByRole('heading', { name: 'Installation and trace', exact: true }).waitFor();
      assert.match(await panel.innerText(), /does not prove an agent loaded/);
      await panel.getByRole('button', { name: 'Unlink · keep traces', exact: true }).click();
      await panel.getByTestId('installation-binding').waitFor({ state: 'detached' });
      assert.equal(await panel.getByTestId('installation-trace').count(), 3);
      assert.equal(fs.readFileSync(file, 'utf8'), original.replace(/\r\n/g, '\n'));
      assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), original);
      const rejected = await page.request.post(base + `/api/local/workspaces/${w2.id}/installations`, {
        data: { versionId: 'missing', name: 'bad', instructionPath: file, configPaths: [] },
      });
      assert.equal(rejected.status(), 404);
      assert.deepEqual(errors, []);
      await page.screenshot({ path: path.resolve('.cache/m4-canvas.png'), fullPage: true });
    } finally {
      release();
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
