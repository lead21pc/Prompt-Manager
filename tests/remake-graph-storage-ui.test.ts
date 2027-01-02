import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, closeDrawer, drawer, focusModule, moduleView, registerFolder } from './graph-helpers';

test(
  'text graph M3: per-instance forms, storage failures, cross-workspace pending writes, canvas conflicts and read errors preserve data',
  { timeout: 150000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-storage-')),
      root = path.join(directory, 'a'),
      other = path.join(directory, 'b');
    fs.mkdirSync(root);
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
      const w = await page.request
          .post(`${base}/api/local/workspaces`, { data: { rootPath: root } })
          .then(r => r.json()),
        w2 = await page.request
          .post(`${base}/api/local/workspaces`, { data: { rootPath: other, activate: false } })
          .then(r => r.json());
      const state = (id = w.id) => page.request.get(`${base}/api/local/workspaces/${id}/studio`).then(r => r.json());
      await page.goto(base);
      const one = await addModule(page, 'config'),
        first = moduleView(page, one);
      await first.getByLabel('Tên cấu hình', { exact: true }).fill('Original');
      await first.getByLabel('Provider phiên thử', { exact: true }).selectOption('codex-cli');
      await first.getByLabel('Model phiên thử', { exact: true }).fill('fixture');
      await first.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
      await first.getByRole('status').waitFor();
      const recordId = (await state()).configs[0].id;
      const two = await addModule(page, 'config'),
        second = moduleView(page, two);
      await second.getByLabel('Cấu hình đã lưu', { exact: true }).selectOption(recordId);
      await second.getByLabel('Tên cấu hình', { exact: true }).fill('Newer from second');
      await second.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
      await second.getByRole('status').waitFor();
      await focusModule(page, one);
      assert.equal(await first.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Original');
      assert.match(await first.getByRole('alert').innerText(), /Record đã đổi/);
      await first.getByRole('button', { name: 'Tải lại cấu hình và tình huống', exact: true }).click();
      await page.waitForFunction(
        id =>
          document.querySelector<HTMLInputElement>(`[data-node-instance="${id}"] label input`)?.value ===
          'Newer from second',
        one,
      );
      await focusModule(page, two);
      await second.getByLabel('Tên cấu hình', { exact: true }).fill('Keep failed edit');
      await page.route('**/studio/configs', route =>
        route.fulfill({
          status: 507,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'fixture storage failure' }),
        }),
      );
      await second.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
      await second.getByRole('alert').filter({ hasText: 'fixture storage failure' }).waitFor();
      assert.equal((await state()).configs[0].revision, 2);
      await second.getByRole('button', { name: 'Đóng vùng Cấu hình chạy', exact: true }).click();
      await focusModule(page, two);
      assert.equal(await second.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Keep failed edit');
      await page.unroute('**/studio/configs');
      let started!: () => void;
      const pending = new Promise<void>(r => {
          started = r;
        }),
        gate = new Promise<void>(r => {
          release = r;
        });
      await page.route('**/studio/configs', async route => {
        started();
        await gate;
        await route.continue();
      });
      await second.getByLabel('Tên cấu hình', { exact: true }).fill('Pending A');
      const ack = page.waitForResponse(r => r.url().endsWith('/studio/configs') && r.request().method() === 'POST');
      await second.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
      await pending;
      await (await drawer(page, 'files')).getByLabel('Workspace đã đăng ký').selectOption(w2.id);
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await closeDrawer(page);
      assert.equal(await page.getByTestId('config-surface').count(), 0);
      const otherNode = await addModule(page, 'config');
      assert.equal(await moduleView(page, otherNode).getByLabel('Tên cấu hình', { exact: true }).inputValue(), '');
      await (await drawer(page, 'files')).getByLabel('Workspace đã đăng ký').selectOption(w.id);
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await closeDrawer(page);
      await focusModule(page, two);
      assert.equal(await second.getByLabel('Tên cấu hình', { exact: true }).isDisabled(), true);
      release();
      assert.equal((await ack).status(), 200);
      await page.unroute('**/studio/configs');
      await page.waitForFunction(id => {
        const input = document.querySelector<HTMLInputElement>(`[data-node-instance="${id}"] input`);
        return !!input && !input.matches(':disabled');
      }, two);
      assert.equal(await second.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Pending A');
      assert.equal((await state()).configs[0].revision, 3);
      assert.equal((await state(w2.id)).configs.length, 0);
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'),
      );
      const saved = (await state()).canvas;
      await page.request.put(`${base}/api/local/workspaces/${w.id}/studio/canvas`, {
        data: { expectedRevision: saved.revision, snapshot: saved.snapshot },
      });
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Canvas đã đổi'),
      );
      await focusModule(page, one);
      await first.getByRole('button', { name: 'Tải lại cấu hình và tình huống', exact: true }).click();
      await page.waitForFunction(
        id =>
          document.querySelector<HTMLInputElement>(`[data-node-instance="${id}"] label input`)?.value === 'Pending A',
        one,
      );
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Canvas đã đổi'),
      );
      assert.equal(
        (await state()).canvas.revision,
        saved.revision + 1,
        'refreshing configuration records cannot silently accept a newer board revision',
      );
      await page.getByRole('button', { name: 'Tải lại board', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await page.route('**/studio', route =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'fixture metadata read failure; no reset' }),
        }),
      );
      await page.getByRole('button', { name: 'Tải lại board', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('fixture metadata read failure'),
      );
      assert.equal(await page.getByTestId('config-surface').count(), 2);
      assert.equal(await page.getByRole('button', { name: 'Lưu canvas', exact: true }).isDisabled(), true);
      await page.unroute('**/studio');
      await page.getByRole('button', { name: 'Tải lại board', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await focusModule(page, two);
      assert.equal(await second.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Pending A');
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
