import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import type { ElectronApplication } from 'playwright';
import { addFolder } from './ui-helpers';
import { openTrialNode, prepareTrial, saveTrialInputs } from './remake-m3-helpers';

test('remake M3 Electron: SQLite restores node layout, full sources and immutable prepared manifests across a real process restart', { timeout: 90000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m3-electron-')), root = path.join(directory, 'files'), profile = path.join(directory, 'profile'); fs.mkdirSync(root);
  const file = path.join(root, 'rules.md'), original = '\uFEFF# Rules\r\nKeep context.\r\nOld rule.\r\n'; fs.writeFileSync(file, original);
  const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: profile, GEMINI_API_KEY: '' }; delete env.ELECTRON_RUN_AS_NODE;
  const launch = () => electron.launch({ args: [path.resolve('.')], env, cwd: directory, timeout: 30000 });
  let app: ElectronApplication | undefined;
  try {
    app = await launch(); let page = await app.firstWindow(); page.setDefaultTimeout(12000); await app.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 1; });
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    await page.locator('#rail').waitFor(); await addFolder(page, root); await page.getByRole('button', { name: /rules.md markdown/ }).click();
    const draft = '# Rules\nKeep an unsaved document draft too.\n'; await page.getByLabel('Nội dung tài liệu', { exact: true }).fill(draft);
    const documentId = await page.getByLabel('Nội dung tài liệu', { exact: true }).getAttribute('data-document');
    await page.getByTestId('reader-surface').getByRole('button', { name: 'Đóng vùng Đọc / sửa', exact: true }).click();
    await saveTrialInputs(page);
    await page.locator('#rail [data-tray-item=editor]').click();
    const source = await page.getByLabel('Nguồn canvas A').locator('option').filter({ hasText: 'rules.md' }).getAttribute('value'); assert.ok(source);
    await page.getByLabel('Nguồn canvas A').selectOption(source); const fullB = '# Rules\nKeep context.\nNew rule.\n'; await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB);
    await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await page.getByTestId('delta-group').first().waitFor();
    const trial = await prepareTrial(page, 'Phiên khôi phục Electron'); await trial.getByRole('button', { name: 'Gắn cạnh', exact: true }).click();
    const config = await openTrialNode(page, 'config'), node = page.locator('.react-flow__node[data-id=config]'); await node.locator('.studio-grip').click();
    const handle = node.locator('.react-flow__resize-control.bottom.right.handle'), before = await node.boundingBox(), box = await handle.boundingBox(); assert.ok(box && before);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 25, { steps: 8 }); await page.mouse.up();
    assert.ok((await node.boundingBox())!.width > before.width + 20);
    await config.getByRole('button', { name: 'Đóng vùng Cấu hình chạy', exact: true }).click();
    await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click(); await page.waitForFunction(() => document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'));
    const workspaceId = await page.getByLabel('Workspace đã đăng ký').inputValue();
    const state = await page.evaluate(async id => (await fetch(`/api/local/workspaces/${id}/studio`)).json(), workspaceId), manifest = state.manifests[0];
    assert.equal(manifest.left.content, original.slice(1)); assert.equal(manifest.right.content, fullB); assert.equal(manifest.left.provenance.kind, 'current');
    await page.waitForFunction(async id => (await (await fetch(`/api/local/documents/${id}/draft`)).json())?.content?.includes('unsaved document'), documentId);
    // Clearing the renderer store proves persistence belongs to SQLite, not Local Storage.
    await page.evaluate(() => localStorage.clear()); await app.close(); app = await launch(); page = await app.firstWindow(); page.setDefaultTimeout(12000); await app.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 1; }); page.on('pageerror', error => errors.push(error.message));
    await page.getByTestId('frozen-manifest').waitFor();
    assert.equal(await page.getByTestId('trial-surface').evaluate(e => !!e.closest('.studio-dock')), true);
    assert.equal(await page.locator('.react-flow__node[data-id=config]').count(), 0, 'a closed configuration node stays closed after restart');
    await openTrialNode(page, 'config');
    const restoredConfig = page.getByTestId('config-surface'); assert.equal(await restoredConfig.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Cấu hình giữ dữ liệu');
    const nodeWidth = await page.locator('.react-flow__node[data-id=config]').evaluate(e => (e as HTMLElement).style.width);
    assert.equal(parseFloat(nodeWidth), state.canvas.snapshot.nodes.find((n: any) => n.id === 'config').width);
    assert.equal(await page.getByLabel('Nguồn canvas A').inputValue(), source); assert.equal(await page.getByLabel('Bản đầy đủ B', { exact: true }).inputValue(), fullB);
    const after = await page.evaluate(async id => (await fetch(`/api/local/workspaces/${id}/studio`)).json(), workspaceId); assert.deepEqual(after.manifests[0], manifest); assert.equal(after.manifests[0].execution, null);
    await page.locator('#rail [data-tray-item=editor]').click(); await page.getByRole('button', { name: /rules.md markdown/ }).click(); assert.equal(await page.getByLabel('Nội dung tài liệu', { exact: true }).inputValue(), draft);
    assert.equal(fs.readFileSync(file, 'utf8'), original); assert.deepEqual(errors, []);
  } finally { await app?.close(); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }); }
});
