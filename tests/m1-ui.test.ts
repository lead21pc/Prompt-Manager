import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { addFolder, goHistory, goTab } from './ui-helpers';
import { drawer } from './graph-helpers';

test('M1 LIVE browser: workspace/editor/save/reopen/search/revision/split-inline offline; failed saves keep draft', async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m1-ui-'));
  const root = path.join(directory, 'Thư mục UI');
  fs.mkdirSync(path.join(root, 'nested'), { recursive: true });
  const file = path.join(root, 'nested', 'Tài liệu.md');
  const original = '# Heading\r\nTiếng Việt original\r\nthird line\r\n';
  fs.writeFileSync(file, '\uFEFF' + original);
  fs.writeFileSync(path.join(root, 'invalid.yaml'), 'bad: [');
  process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'legacy.json');
  process.env.PROMPT_MANAGER_NO_LISTEN = '1';
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY;
  const { startServer } = await import('../server');
  const server = await startServer();
  if (!server.listening) await once(server, 'listening');
  let browser: any;
  try {
    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors: string[] = [];
    page.on('pageerror', (e: Error) => errors.push(e.message));
    const editor = page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true });
    const openFile = async () => {
      await drawer(page, 'files');
      await page.getByRole('button', { name: /Tài liệu.md markdown/ }).click();
    };
    await page.goto('http://127.0.0.1:3000');
    await addFolder(page, root);
    await openFile();
    assert.equal(await editor.inputValue(), original.replace(/\r\n/g, '\n'));
    const changed = '# Heading\nTiếng Việt changed\nthird line\nnew line\n';
    await editor.fill(changed);
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
    assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF' + changed.replace(/\n/g, '\r\n'));
    await openFile(); // Reads the file from disk again.
    await page.waitForFunction(() =>
      document.querySelector<HTMLTextAreaElement>('textarea[data-document]')?.value.includes('changed'),
    );
    await page.reload();
    await openFile();
    assert.equal(await editor.inputValue(), changed);
    await page.getByLabel('Tìm nội dung').fill('third line');
    await page.getByRole('button', { name: 'Tìm', exact: true }).click();
    await page.getByRole('button', { name: /Tài liệu.md:3/ }).click();
    await page.waitForFunction(() => {
      const a = document.querySelector<HTMLTextAreaElement>('textarea[data-document]');
      return a?.value.slice(a.selectionStart, a.selectionEnd) === 'third line';
    });
    await goHistory(page);
    await page
      .getByRole('region', { name: 'Lịch sử revision' })
      .getByRole('button', { name: 'So sánh', exact: true })
      .click();
    const diff = page.getByTestId('physical-diff');
    await diff.waitFor();
    assert.equal(await diff.getAttribute('data-layout'), 'split');
    const splitIds = await diff
      .getByTestId('diff-old-pane')
      .locator('[data-change]')
      .evaluateAll((elements: Element[]) => elements.map(e => e.getAttribute('data-change')));
    assert.deepEqual(
      await diff
        .getByTestId('diff-new-pane')
        .locator('[data-change]')
        .evaluateAll((elements: Element[]) => elements.map(e => e.getAttribute('data-change'))),
      splitIds,
    );
    await page.getByRole('button', { name: 'Liền dòng', exact: true }).click();
    assert.equal(await diff.getAttribute('data-layout'), 'inline');
    assert.deepEqual(
      await diff
        .locator('[data-change]')
        .evaluateAll((elements: Element[]) => elements.map(e => e.getAttribute('data-change'))),
      splitIds,
    );
    await page.getByRole('button', { name: 'Thay đổi sau', exact: true }).click();
    await page.getByRole('button', { name: 'Thay đổi trước', exact: true }).click();
    await page.getByRole('button', { name: 'Đọc snapshot cũ', exact: true }).click();
    assert.equal(await page.getByTestId('snapshot-content').textContent(), original);
    if (process.env.M1_SCREENSHOT) await page.screenshot({ path: process.env.M1_SCREENSHOT, fullPage: true });
    await goTab(page, 'edit');
    await editor.fill(changed + 'retained draft');
    // SIMULATED DEPENDENCY: HTTP failure tests UI draft persistence independently from backend filesystem failures.
    await page.route('**/api/local/documents/*', (route: any) =>
      route.request().method() === 'PUT'
        ? route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'SIMULATED DEPENDENCY: save failure' }),
          })
        : route.continue(),
    );
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'SIMULATED DEPENDENCY' }).waitFor();
    assert.equal(await editor.inputValue(), changed + 'retained draft');
    page.once('dialog', (d: any) => d.accept());
    await page.reload();
    await openFile();
    assert.equal(await editor.inputValue(), changed + 'retained draft');
    await page.unroute('**/api/local/documents/*');
    fs.writeFileSync(file, 'external content');
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'thay đổi bên ngoài' }).waitFor();
    assert.equal(fs.readFileSync(file, 'utf8'), 'external content');
    assert.equal(await editor.inputValue(), changed + 'retained draft');
    await page.getByRole('button', { name: 'Mở lại file', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'file trên đĩa đã thay đổi' }).waitFor();
    page.once('dialog', (d: any) => d.accept());
    await page.getByRole('button', { name: 'Bỏ draft / nạp lại', exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector<HTMLTextAreaElement>('textarea[data-document]')?.value === 'external content',
    );
    await page.getByRole('button', { name: /invalid.yaml yaml/ }).click();
    await page.getByRole('alert').filter({ hasText: 'YAML không hợp lệ' }).waitFor();
    await editor.fill('bad: [still invalid');
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
    assert.equal(fs.readFileSync(path.join(root, 'invalid.yaml'), 'utf8'), 'bad: [still invalid');
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
