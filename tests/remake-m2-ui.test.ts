import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, goTab } from './ui-helpers';

test('remake M2: canvas movement, aligned A/B deltas and detached editors preserve drafts, selection, conflicts and revisions', { timeout: 150000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-remake-canvas-')), root = path.join(directory, 'files'); fs.mkdirSync(root);
  const original = '\uFEFF# Rules\r\nKeep every rule.\r\nOld line.\r\n', file = path.join(root, 'a.md');
  fs.writeFileSync(file, original); fs.writeFileSync(path.join(root, 'b.md'), '# Rules\nKeep every rule.\nNew line.\nExtra line.\n');
  Object.assign(process.env, { PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'), PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'), PROMPT_MANAGER_NO_LISTEN: '1', NODE_ENV: 'production', GEMINI_API_KEY: '' });
  const { startServer } = await import('../server');
  const server = await startServer({ port: 0 }), base = `http://127.0.0.1:${(server.address() as any).port}`;
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }); page.setDefaultTimeout(12000);
    const errors: string[] = [], writes: string[] = [], payloads: any[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.method() === 'PUT' && /\/draft$/.test(r.url())) writes.push(r.url()); if (r.method() === 'POST' && r.url().endsWith('/api/local/diff')) payloads.push(r.postDataJSON()); });
    const canvas = page.getByRole('region', { name: 'Xưởng tự do', exact: true });
    const delta = page.getByTestId('delta-surface'), reader = page.getByTestId('reader-surface');
    const editor = page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true });
    const place = async (surface: typeof reader, name: string) => { await surface.getByRole('button', { name, exact: true }).click(); await surface.waitFor(); };
    await page.goto(base); await addFolder(page, root); await page.getByRole('button', { name: /a.md markdown/ }).click();
    await editor.waitFor();
    const a = await page.getByLabel('Nguồn canvas A').locator('option').filter({ hasText: 'a.md' }).getAttribute('value'); await page.getByLabel('Nguồn canvas A').selectOption(a!);
    const b = await page.getByLabel('Nguồn canvas B').locator('option').filter({ hasText: 'b.md' }).getAttribute('value'); await page.getByLabel('Nguồn canvas B').selectOption(b!);
    await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await delta.getByTestId('delta-group').first().waitFor();
    assert.match(await delta.innerText(), /Old line\./); assert.match(await delta.innerText(), /New line\./); assert.doesNotMatch(await delta.innerText(), /Keep every rule/);
    assert.equal(payloads[0].left.kind, 'current'); assert.equal(payloads[0].right.kind, 'current');
    await goTab(page, 'diff');
    assert.equal(await page.getByLabel('Tài liệu A', { exact: true }).inputValue(), a);
    assert.equal(await page.getByLabel('Tài liệu B', { exact: true }).inputValue(), b);
    await goTab(page, 'edit'); assert.match(await delta.innerText(), /Old line\./);
    const aligned = await delta.getByTestId('delta-group').evaluateAll(groups => groups.every(group => { const a = group.children[0].getBoundingClientRect(), b = group.children[1].getBoundingClientRect(); return Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1; })); assert.equal(aligned, true);
    const sourceA = await page.locator('.react-flow__node[data-id=A]').boundingBox(), sourceB = await page.locator('.react-flow__node[data-id=B]').boundingBox();
    assert.ok(sourceA && sourceB && sourceA.y + sourceA.height < sourceB.y, 'file source nodes must not overlap when revision selectors are visible');
    await canvas.screenshot({ path: '.cache/m2-canvas-clean.png' });
    await place(delta, 'Gắn cạnh'); await place(delta, 'Tách node'); await place(delta, 'Gắn vào Editor');
    assert.match(await delta.innerText(), /Old line\./);
    // Editing uses the same textarea and one writer through every placement.
    const draft = '# Rules\nA shared draft.\n' + Array.from({ length: 70 }, (_, i) => `Line ${i}`).join('\n');
    await editor.fill(draft); await editor.focus(); await editor.press('Control+Home'); await editor.press('ArrowRight'); await editor.press('Shift+ArrowRight'); await editor.press('Shift+ArrowRight');
    await editor.evaluate((el: HTMLTextAreaElement) => { (window as any).m2Editor = el; el.scrollTop = 120; });
    const position = await editor.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd, el.scrollTop]);
    for (const mode of ['Tách node', 'Gắn vào Editor', 'Gắn cạnh']) {
      await place(reader, mode);
      assert.equal(await editor.inputValue(), draft);
      assert.equal(await editor.evaluate(el => el === (window as any).m2Editor), true);
      assert.deepEqual(await editor.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd, el.scrollTop]), position);
    }
    await page.waitForTimeout(1000); assert.equal(writes.length, 1); assert.equal(fs.readFileSync(file, 'utf8'), original);
    // Drag and zoom are real input, independent of editable content.
    await canvas.scrollIntoViewIfNeeded(); await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
    const grip = page.locator('.react-flow__node[data-id=A] .studio-grip'); await grip.hover();
    const before = await grip.boundingBox(); assert.ok(before);
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2); await page.mouse.down(); await page.mouse.move(before.x + before.width / 2 + 65, before.y + before.height / 2 + 55, { steps: 10 }); await page.mouse.up();
    const after = await grip.boundingBox(); assert.ok(after && after.x > before.x + 40);
    const transform = () => page.locator('.react-flow__viewport').getAttribute('style'); const moved = await transform();
    await page.locator('.react-flow__controls-zoomin').click(); assert.notEqual(await transform(), moved);
    await page.getByLabel('Bản đang đọc').getByRole('button', { name: 'Bản đầy đủ A', exact: true }).click();
    assert.match(await page.getByLabel('Nguồn đầy đủ đang đọc').inputValue(), /Old line/); assert.equal(await page.getByLabel('Nguồn đầy đủ đang đọc').getAttribute('readonly'), '');
    await page.getByLabel('Bản đang đọc').getByRole('button', { name: 'a.md', exact: true }).click();
    await goTab(page, 'diff'); await goTab(page, 'edit'); assert.equal(await editor.inputValue(), draft);
    assert.equal(await page.getByTestId('diff-surface').isVisible(), true, 'focusing the Editor keeps the comparison node open');
    await page.getByRole('button', { name: 'Sắp xếp lại canvas', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.react-flow__node[data-id=A]')?.getAttribute('style')?.includes('translate(40px, 60px)'));
    // Source edits invalidate the old result; requests keep the entire pasted texts.
    await page.getByLabel('Nguồn canvas A').selectOption(''); await page.getByLabel('Nguồn canvas B').selectOption('');
    const fullA = 'Shared context.\nRemoved part.\nEnd context.', fullB = 'Shared context.\nAdded part.\nEnd context.';
    await page.getByLabel('Bản đầy đủ A', { exact: true }).fill(fullA); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB);
    assert.equal(await delta.getByTestId('delta-group').count(), 0);
    await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await delta.getByTestId('delta-group').first().waitFor();
    assert.deepEqual(payloads.at(-1), { left: { kind: 'text', text: fullA }, right: { kind: 'text', text: fullB } });
    await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB + '\nMore'); assert.equal(await delta.getByTestId('delta-group').count(), 0);
    for (const [left, right, count] of [
      ['Head\nOld one.\nMiddle\nOld two.\nTail', 'Head\nNew one.\nMiddle\nNew two.\nTail', 2],
      ['Keep.\nRemoved.\nTail.', 'Keep.\nTail.', 1],
      ['Keep.\nTail.', 'Keep.\n\nTail.', 1],
      ['Same.\n', 'Same.\n', 0],
    ] as const) {
      await page.getByLabel('Bản đầy đủ A', { exact: true }).fill(left); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(right);
      const compared = page.waitForResponse(r => r.url().endsWith('/api/local/diff') && r.request().method() === 'POST');
      await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await compared;
      await page.waitForFunction(count => document.querySelectorAll('[data-testid=delta-group]').length === count, count);
      if (right.includes('\n\n')) assert.equal(await delta.locator('[data-side=new] pre').textContent(), '', 'an inserted empty line is distinct from an absent counterpart');
      if (!count) assert.match(await delta.innerText(), /Không có thay đổi/);
    }
    await editor.scrollIntoViewIfNeeded(); await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
    assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF' + draft.replace(/\n/g, '\r\n'));
    await editor.fill('keep this conflicting draft'); fs.writeFileSync(file, 'external content');
    await page.getByRole('button', { name: 'Lưu file', exact: true }).click(); await page.getByRole('alert').filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
    assert.equal(fs.readFileSync(file, 'utf8'), 'external content'); assert.equal(await editor.inputValue(), 'keep this conflicting draft');
    await page.waitForTimeout(800); page.once('dialog', d => d.accept()); await page.reload(); await editor.waitFor();
    assert.equal(await editor.inputValue(), 'keep this conflicting draft');
    // Every screen width has a reachable reader and no horizontal page overflow.
    for (const width of [1280, 1920, 2560]) {
      await page.setViewportSize({ width, height: 1080 }); await page.waitForTimeout(100);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    }
    await page.getByLabel('Bản đầy đủ A', { exact: true }).fill(fullA); await page.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB);
    await page.getByRole('button', { name: 'Phân giải A/B', exact: true }).click(); await delta.getByTestId('delta-group').first().waitFor();
    await page.getByRole('button', { name: 'Sắp xếp lại canvas', exact: true }).click();
    await page.waitForTimeout(200); await canvas.scrollIntoViewIfNeeded();
    await page.screenshot({ path: '.cache/m2-canvas.png', fullPage: true });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise<void>(r => server.close(() => r())); fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 }); }
});
