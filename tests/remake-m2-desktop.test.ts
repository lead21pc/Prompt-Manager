import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import type { ElectronApplication } from 'playwright';
import { addFolder, goTab } from './ui-helpers';

test('remake M2 Electron: real canvas detach, resize, shared draft and complete-source comparison survive an app restart', { timeout: 90000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-canvas-electron-')), root = path.join(directory, 'files'), profile = path.join(directory, 'profile'); fs.mkdirSync(root);
  const file = path.join(root, 'canvas.md'), original = '# Rules\nPreserve all files.\n'; fs.writeFileSync(file, original);
  const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: profile, GEMINI_API_KEY: '' }; delete env.ELECTRON_RUN_AS_NODE;
  const launch = () => electron.launch({ args: [path.resolve('.')], env, cwd: directory, timeout: 30000 });
  let app: ElectronApplication | undefined;
  try {
    app = await launch(); let page = await app.firstWindow(); page.setDefaultTimeout(12000);
    // Only the blocking native confirmation is supplied by the harness, as in the existing restart test.
    await app.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 1; });
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.locator('#pm.canvas-app #rail').waitFor();
    assert.equal(await page.locator('.react-flow__node[data-id=ver]').count(), 0);
    await page.locator('#rail [data-tray-item=ver]').dragTo(page.locator('.react-flow__pane'), { targetPosition: { x: 320, y: 140 } });
    const versionNode = page.locator('.react-flow__node[data-id=ver]'); await versionNode.waitFor();
    await versionNode.getByRole('button', { name: 'Đóng node Phiên bản', exact: true }).click();
    await addFolder(page, root); await page.getByRole('button', { name: /canvas.md markdown/ }).click();
    const reader = page.getByTestId('reader-surface'), editor = page.getByLabel('Nội dung tài liệu', { exact: true });
    const draft = '# Rules\nPreserve all files and drafts.\n'; await editor.fill(draft);
    await reader.getByRole('button', { name: 'Tách node', exact: true }).click();
    const node = page.locator('.react-flow__node[data-id=reader]'); await node.waitFor();
    await node.locator('.studio-grip').click();
    const handle = node.locator('.react-flow__resize-control.bottom.right.handle'), before = await node.boundingBox(); const box = await handle.boundingBox(); assert.ok(box && before);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20, { steps: 8 }); await page.mouse.up();
    const after = await node.boundingBox(); assert.ok(after && after.width > before.width + 25);
    assert.equal(await editor.inputValue(), draft);
    await reader.getByRole('button', { name: 'Gắn cạnh', exact: true }).click();
    await page.getByLabel('Bản đầy đủ A', { exact: true }).fill(original); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(draft);
    await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await page.getByTestId('delta-group').first().waitFor();
    assert.match(await page.getByTestId('delta-surface').innerText(), /Preserve all files and drafts/);
    const id = await editor.getAttribute('data-document');
    await page.waitForFunction(async id => { const response = await fetch(`/api/local/documents/${id}/draft`); return (await response.json())?.content?.includes('and drafts'); }, id);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    await app.close(); app = await launch(); page = await app.firstWindow(); page.setDefaultTimeout(12000); page.on('pageerror', e => errors.push(e.message));
    await page.locator('#rail').waitFor(); await goTab(page, 'edit'); await page.getByRole('button', { name: /canvas.md markdown/ }).click();
    assert.equal(await page.getByLabel('Nội dung tài liệu', { exact: true }).inputValue(), draft);
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click(); await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
    assert.equal(fs.readFileSync(file, 'utf8'), draft); assert.deepEqual(errors, []);
  } finally { await app?.close(); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }); }
});
