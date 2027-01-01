import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

test('Simple workbench restores the v0.5 workflow on shared drafts, revisions and comparisons without creating nodes', { timeout: 90000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-simple-')), root = path.join(directory, 'files'); fs.mkdirSync(root);
  const file = path.join(root, 'AGENTS.md'); fs.writeFileSync(file, '\uFEFF# Rules\r\nKeep data.\r\n');
  Object.assign(process.env, { PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'), PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'), PROMPT_MANAGER_NO_LISTEN: '1', NODE_ENV: 'production', GEMINI_API_KEY: '' });
  const { startServer, localWorkspaceApi } = await import('../server'), server = await startServer({ port: 0 }), base = `http://127.0.0.1:${(server.address() as any).port}`, browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addInitScript(() => { if (!localStorage.getItem('pm-settings')) localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'simple', area: 'agents', tab: 'home' })); localStorage.setItem('pm-picker', '"open"'); localStorage.setItem('pm-compare-view', '"full"'); });
    const page = await context.newPage(); page.setDefaultTimeout(8000); const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    const response = await page.request.post(`${base}/api/local/workspaces`, { data: { rootPath: root } }), workspace = await response.json(); assert.ok(response.ok());
    await page.goto(base); await page.locator('[data-workbench=simple]').waitFor();
    const tab = async (name: string) => { await page.locator(`#rail [data-tab=${name}]`).click(); };
    await tab('edit'); await page.getByRole('button', { name: /AGENTS.md markdown/ }).click();
    const editor = page.locator('textarea[data-document]'); await editor.fill('# Rules\nKeep every draft.\n'); const element = await editor.elementHandle();
    await tab('home'); await tab('edit'); assert.equal(await editor.inputValue(), '# Rules\nKeep every draft.\n'); assert.equal(await editor.evaluate((node, original) => node === original, element), true);
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Đã lưu file và xác nhận revision.' }).waitFor(); assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF# Rules\r\nKeep every draft.\r\n');
    await editor.fill('Bản nháp được giữ'); fs.writeFileSync(file, 'External edit');
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click(); await page.getByRole('alert').filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
    await page.getByRole('button', { name: 'English', exact: true }).click(); await page.getByRole('alert').filter({ hasText: 'The file was changed outside the app' }).waitFor(); assert.equal(await editor.inputValue(), 'Bản nháp được giữ');
    await tab('diff'); await page.getByLabel('Pasted text A', { exact: true }).fill('Full source A'); await page.getByLabel('Pasted text B', { exact: true }).fill('Full source B');
    await page.getByRole('button', { name: 'Compare A/B', exact: true }).click(); await page.getByTestId('physical-diff').waitFor(); assert.match(await page.getByTestId('physical-diff').innerText(), /Full source/);
    await tab('audit'); await page.getByRole('heading', { name: /Audit|Check|Kiểm tra/ }).first().waitFor();
    await tab('ver'); await page.getByRole('button', { name: 'Save history of a file', exact: true }).click(); await page.getByLabel('Old revision', { exact: true }).waitFor(); assert.ok(await page.getByLabel('Old revision', { exact: true }).locator('option').count() >= 2);
    await page.getByRole('button', { name: 'Read the old revision', exact: true }).click(); await page.getByTestId('snapshot-content').waitFor();
    for (const name of ['log', 'lib', 'set', 'edit']) await tab(name);
    assert.equal(await editor.inputValue(), 'Bản nháp được giữ'); assert.equal(await page.locator('.react-flow').count(), 0);
    const studio = await page.request.get(`${base}/api/local/workspaces/${workspace.id}/studio`).then(r => r.json()); assert.equal(studio.canvas, null);
    await page.screenshot({ path: '.cache/simple-cp1.png' });
    page.once('dialog', d => d.accept()); await page.reload(); await page.getByLabel('Document text', { exact: true }).waitFor(); assert.equal(await page.getByLabel('Document text', { exact: true }).inputValue(), 'Bản nháp được giữ');
    assert.equal(fs.readFileSync(file, 'utf8'), 'External edit'); assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise<void>(r => server.close(() => r())); localWorkspaceApi.close(); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }); }
});
