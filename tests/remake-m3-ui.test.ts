import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder } from './ui-helpers';
import { openTrialNode, prepareTrial, saveTrialInputs } from './remake-m3-helpers';

test('remake M3 UI: durable nodes, immutable full inputs, workspace ownership and write failures preserve working data', { timeout: 150000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m3-ui-')), root = path.join(directory, 'files'), other = path.join(directory, 'other'); fs.mkdirSync(root); fs.mkdirSync(other);
  const file = path.join(root, 'AGENTS.md'), original = '\uFEFF# Rules\r\nPreserve all context.\r\n'; fs.writeFileSync(file, original);
  Object.assign(process.env, { PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'), PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'), PROMPT_MANAGER_NO_LISTEN: '1', NODE_ENV: 'production', GEMINI_API_KEY: '' });
  const { startServer, localWorkspaceApi } = await import('../server'); const server = await startServer({ port: 0 }), base = `http://127.0.0.1:${(server.address() as any).port}`;
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.setDefaultTimeout(10000); const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base); await addFolder(page, root);
    await page.waitForFunction(() => !!document.querySelector<HTMLSelectElement>('[aria-label="Workspace đã đăng ký"]')?.value && !document.querySelector('.studio-work[inert]'));
    const workspaceId = await page.getByLabel('Workspace đã đăng ký').inputValue();
    const studio = () => page.request.get(`${base}/api/local/workspaces/${workspaceId}/studio`).then(r => r.json());
    await page.locator('#rail [data-tray-item=config]').dragTo(page.locator('.react-flow__pane'), { targetPosition: { x: 350, y: 180 } });
    await page.getByTestId('config-surface').waitFor();
    await saveTrialInputs(page);
    const config = await openTrialNode(page, 'config');
    await config.getByLabel('Tên cấu hình', { exact: true }).fill('Chưa ghi được');
    await page.route('**/studio/configs', route => route.fulfill({ status: 507, contentType: 'application/json', body: JSON.stringify({ error: 'fixture storage failure' }) }));
    await config.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click(); await config.getByRole('alert').filter({ hasText: 'fixture storage failure' }).waitFor();
    assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Chưa ghi được'); assert.equal((await studio()).configs[0].revision, 1);
    await config.getByRole('button', { name: 'Đóng vùng Cấu hình chạy', exact: true }).click(); await openTrialNode(page, 'config');
    assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Chưa ghi được');
    await config.getByRole('button', { name: 'Gắn cạnh', exact: true }).click(); await config.getByRole('button', { name: 'Gắn vào Editor', exact: true }).click();
    assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Chưa ghi được');
    await page.unroute('**/studio/configs'); await config.getByRole('button', { name: 'Bỏ sửa cấu hình', exact: true }).click();
    await config.getByRole('button', { name: 'Gắn cạnh', exact: true }).click();
    // Pasted A/B is the complete input, including common context omitted by the delta.
    const fullA = 'Shared context.\nOld heading.\nKeep footer.', fullB = 'Shared context.\nNew heading.\nKeep footer.';
    await page.locator('#rail [data-tray-item=editor]').click();
    await page.getByLabel('Bản đầy đủ A', { exact: true }).fill(fullA); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB);
    await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await page.getByTestId('delta-group').first().waitFor();
    const trial = await prepareTrial(page); const manifest = (await studio()).manifests[0];
    assert.equal(manifest.left.content, fullA); assert.equal(manifest.right.content, fullB); assert.equal(manifest.execution, null);
    // Editing a source revokes confirmation. Updating a configuration cannot mutate an old manifest.
    await trial.getByRole('checkbox').check(); await page.locator('#rail [data-tray-item=editor]').click(); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB + '\nExtra.');
    await openTrialNode(page, 'trial'); assert.equal(await trial.getByRole('checkbox').isChecked(), false); assert.equal(await trial.getByRole('button', { name: 'Lưu manifest phiên thử', exact: true }).isEnabled(), false);
    await openTrialNode(page, 'config'); await config.getByLabel('Tên cấu hình', { exact: true }).fill('Cấu hình sửa sau'); await config.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
    await config.getByRole('status').filter({ hasText: 'Đã lưu cấu hình.' }).waitFor(); assert.deepEqual((await studio()).manifests[0], manifest);
    await config.getByLabel('Tên cấu hình', { exact: true }).fill('Buffer thuộc workspace đầu');
    // A separate workspace does not inherit configuration/scenario records; switching back restores its unsaved form.
    const w2 = await page.request.post(`${base}/api/local/workspaces`, { data: { rootPath: other, activate: false } }).then(r => r.json());
    await page.reload(); // Browser restart intentionally discards the unsaved in-memory edit, saved records remain.
    await page.getByRole('button', { name: 'Lưu canvas', exact: true }).waitFor(); await openTrialNode(page, 'config');
    await config.getByLabel('Cấu hình đã lưu', { exact: true }).selectOption(manifest.config.id); await config.getByLabel('Tên cấu hình', { exact: true }).fill('Buffer thuộc workspace đầu');
    await page.getByLabel('Workspace đã đăng ký').selectOption(w2.id); await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
    await openTrialNode(page, 'config'); assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), '');
    await page.getByLabel('Workspace đã đăng ký').selectOption(workspaceId); await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
    await openTrialNode(page, 'config'); assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Buffer thuộc workspace đầu');
    await config.getByRole('button', { name: 'Bỏ sửa cấu hình', exact: true }).click();
    // An in-flight save remains owned by its workspace even when switching away and back during the request.
    let release!: () => void, started!: () => void; const waiting = new Promise<void>(r => { started = r; }), held = new Promise<void>(r => { release = r; });
    await page.route('**/studio/configs', async route => { started(); await held; await route.continue(); });
    await config.getByLabel('Effort (tùy chọn)', { exact: true }).fill('low'); await config.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click(); await waiting;
    await page.getByLabel('Workspace đã đăng ký').selectOption(w2.id); await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
    await page.getByLabel('Workspace đã đăng ký').selectOption(workspaceId); await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
    await openTrialNode(page, 'config'); assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).isDisabled(), true, 'restoring the view cannot unlock a form with a pending write');
    release(); await config.getByRole('status').filter({ hasText: 'Đã lưu cấu hình.' }).waitFor(); await page.unroute('**/studio/configs');
    assert.equal((await page.request.get(`${base}/api/local/workspaces/${w2.id}/studio`).then(r => r.json())).configs.length, 0);
    // Restore a saved canvas without any browser storage or RAM state.
    await openTrialNode(page, 'scenario'); await page.getByTestId('scenario-surface').getByLabel('Tình huống đã lưu', { exact: true }).selectOption(manifest.scenario.id);
    await page.locator('#rail [data-tray-item=editor]').click(); await page.getByLabel('Bản đầy đủ A', { exact: true }).fill(fullA); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB);
    await openTrialNode(page, 'trial'); await trial.getByLabel('Phiên thử đã lưu', { exact: true }).selectOption(manifest.id);
    await trial.getByRole('button', { name: 'Gắn cạnh', exact: true }).click();
    await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'));
    const savedCanvas = (await studio()).canvas; assert.equal(savedCanvas.snapshot.placement.trial, 'docked');
    await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
    await page.getByTestId('frozen-manifest').waitFor(); assert.equal(await page.getByLabel('Bản đầy đủ A', { exact: true }).inputValue(), fullA); assert.equal(await page.getByLabel('Bản đầy đủ B', { exact: true }).inputValue(), fullB);
    assert.equal(await page.getByTestId('trial-surface').evaluate(e => !!e.closest('.studio-dock')), true);
    await openTrialNode(page, 'config'); assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Cấu hình sửa sau');
    // The legacy recent-document restoration may finish after the M3 GET; it must not reopen a saved closed reader.
    const scanned = await page.request.post(`${base}/api/local/workspaces/${workspaceId}/scan`, { data: {} }).then(r => r.json()), documentId = scanned.documents[0].id;
    await page.evaluate(id => localStorage.setItem('pm-recent', JSON.stringify([id])), documentId);
    await page.route(`**/documents/${documentId}/draft`, async route => { await new Promise(r => setTimeout(r, 400)); await route.continue(); });
    const loadedDraft = page.waitForResponse(r => r.url().endsWith(`/documents/${documentId}/draft`) && r.request().method() === 'GET');
    await page.reload(); await loadedDraft; await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
    await page.waitForTimeout(100);
    assert.equal(await page.getByTestId('reader-surface').isVisible(), false, 'recent document hydration must respect the saved closed reader');
    await page.unroute(`**/documents/${documentId}/draft`);
    // A second writer changes the canvas revision; this UI must report conflict instead of overwriting it.
    await page.request.put(`${base}/api/local/workspaces/${workspaceId}/studio/canvas`, { data: { expectedRevision: savedCanvas.revision, snapshot: savedCanvas.snapshot } });
    await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click(); await page.waitForFunction(() => document.querySelector('.studio-status')?.textContent?.includes('Canvas đã đổi'));
    assert.equal((await studio()).canvas.revision, savedCanvas.revision + 1);
    await page.getByRole('button', { name: 'English', exact: true }).click();
    assert.equal(await config.getByLabel('Configuration name', { exact: true }).inputValue(), 'Cấu hình sửa sau');
    assert.match(await config.getByRole('alert').innerText(), /canvas changed in another session/);
    await page.locator('#rail [data-tray-item=scenario]').click(); assert.equal(await page.getByTestId('scenario-surface').getByLabel('Task / input', { exact: true }).inputValue(), 'Đổi tiêu đề, giữ phần còn lại.');
    await page.locator('#rail [data-tray-item=trial]').click(); assert.match(await page.getByTestId('trial-surface').getByTestId('frozen-manifest').innerText(), /Prepared · Not executed · No results/);
    await page.getByRole('button', { name: 'Tiếng Việt', exact: true }).click();
    await page.screenshot({ path: '.cache/m3-canvas.png', fullPage: true }); assert.equal(fs.readFileSync(file, 'utf8'), original); assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise<void>(r => server.close(() => r())); localWorkspaceApi.close(); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }); }
});
