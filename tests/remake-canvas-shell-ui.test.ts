import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder } from './ui-helpers';

test('remake canvas shell: the whole app is a canvas with an external tray, real node/file drops, concurrent tools and retained buffers', { timeout: 120000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-canvas-shell-')), root = path.join(directory, 'files'); fs.mkdirSync(root);
  const original = '# Rules\nKeep every file.\n', file = path.join(root, 'a.md'); fs.writeFileSync(file, original);
  Object.assign(process.env, { PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'), PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'), PROMPT_MANAGER_NO_LISTEN: '1', NODE_ENV: 'production', GEMINI_API_KEY: '' });
  const { startServer } = await import('../server'); const server = await startServer({ port: 0 }), base = `http://127.0.0.1:${(server.address() as any).port}`;
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.setDefaultTimeout(10000);
    const errors: string[] = [], writes: string[] = []; page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.method() === 'PUT' && /\/draft$/.test(r.url())) writes.push(r.url()); });
    await page.goto(base); await page.locator('#pm.canvas-app .react-flow').waitFor();
    assert.equal(await page.locator('main > header').count(), 0, 'no legacy page header or page switch surrounds the canvas');
    assert.equal(await page.locator('#rail').evaluate(el => !el.closest('.react-flow')), true);
    await page.waitForTimeout(150); await page.screenshot({ path: '.cache/canvas-shell-initial.png' });
    const pane = page.locator('.react-flow__pane'), tool = page.locator('#rail [data-tray-item=ver]');
    assert.equal(await page.locator('.react-flow__node[data-id=ver]').count(), 0);
    await tool.dragTo(pane, { targetPosition: { x: 400, y: 180 } });
    const version = page.locator('.react-flow__node[data-id=ver]'); await version.waitFor();
    const paneBox = await pane.boundingBox(), box = await version.boundingBox(); assert.ok(paneBox && box);
    assert.ok(Math.abs(box.x - (paneBox.x + 400)) < 15 && Math.abs(box.y - (paneBox.y + 180)) < 15, 'the new node is created at the actual drop point');
    await version.getByRole('button', { name: 'Đóng node Phiên bản', exact: true }).click(); await version.waitFor({ state: 'detached' });
    await page.locator('.react-flow__controls-zoomin').click();
    const canvasBox = await pane.boundingBox(); assert.ok(canvasBox);
    await page.mouse.move(canvasBox.x + canvasBox.width - 50, canvasBox.y + canvasBox.height - 70); await page.mouse.down();
    await page.mouse.move(canvasBox.x + canvasBox.width - 110, canvasBox.y + canvasBox.height - 110, { steps: 6 }); await page.mouse.up();
    await tool.dragTo(pane, { targetPosition: { x: 400, y: 180 } }); await version.waitFor();
    const zoomed = await version.boundingBox(), panned = await pane.boundingBox(); assert.ok(zoomed && panned);
    assert.ok(Math.abs(zoomed.x - panned.x - 400) < 15 && Math.abs(zoomed.y - panned.y - 180) < 15, 'drop coordinates stay correct after pan and zoom');
    await version.getByRole('button', { name: 'Đóng node Phiên bản', exact: true }).click();
    await page.locator('#rail [data-tray-item=lib]').click(); await page.getByTestId('lib-surface').waitFor();
    await tool.click(); await version.waitFor(); assert.equal(await page.getByTestId('lib-surface').isVisible(), true, 'opening a tool does not replace another canvas node');
    // Real file rows in the external tray also create source nodes, without modifying the file or draft.
    await addFolder(page, root); const row = page.getByRole('button', { name: /a.md markdown/ });
    await row.dragTo(pane, { targetPosition: { x: 180, y: 180 } });
    const fileNode = page.locator('.react-flow__node').filter({ has: page.getByLabel('Nội dung file nguồn') }); await fileNode.waitFor();
    assert.equal(await fileNode.getByLabel('Nội dung file nguồn').inputValue(), original);
    await fileNode.getByRole('button', { name: 'Dùng làm A', exact: true }).click(); assert.equal(fs.readFileSync(file, 'utf8'), original);
    await fileNode.getByRole('button', { name: 'Mở để sửa', exact: true }).click(); const editor = page.getByLabel('Nội dung tài liệu', { exact: true }); await editor.waitFor();
    const draft = '# Rules\nOne shared, retained draft.\n'; await editor.fill(draft);
    await editor.evaluate(el => { (window as any).shellEditor = el; });
    await page.getByTestId('reader-surface').getByRole('button', { name: 'Đóng vùng Đọc / sửa', exact: true }).click();
    assert.equal(await editor.count(), 0); await page.locator('#rail [data-tray-item=reader]').click(); await editor.waitFor();
    assert.equal(await editor.inputValue(), draft); assert.equal(await editor.evaluate(el => el === (window as any).shellEditor), true);
    await page.getByTestId('reader-surface').getByRole('button', { name: 'Đóng vùng Đọc / sửa', exact: true }).click();
    await row.click(); await editor.waitFor();
    assert.equal(await editor.inputValue(), draft, 'opening the same file reopens its closed reader without replacing the buffer');
    await page.waitForTimeout(900); assert.equal(writes.length, 1); assert.equal(fs.readFileSync(file, 'utf8'), original);
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor(); assert.equal(fs.readFileSync(file, 'utf8'), draft);
    for (const width of [1280, 1920, 2560]) { await page.setViewportSize({ width, height: 1000 }); await page.waitForTimeout(80); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true); }
    await page.getByTestId('reader-surface').getByRole('button', { name: 'Đóng vùng Đọc / sửa', exact: true }).click();
    await page.getByRole('button', { name: 'Sắp xếp lại canvas', exact: true }).click();
    await page.screenshot({ path: '.cache/canvas-shell.png' }); assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise<void>(r => server.close(() => r())); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }); }
});
