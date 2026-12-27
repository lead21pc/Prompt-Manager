import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, advanced, goTab } from './ui-helpers';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-v03-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test('v0.3 browser: two folders, dragging, automatic diff, Ask Agents, splitter, recent pairs, own limits', { timeout: 100000 }, async () => {
  const [mine, project] = ['global', 'project'].map(name => { const folder = path.join(directory, name); fs.mkdirSync(folder); return folder; });
  fs.writeFileSync(path.join(mine, 'Global v8.9.md'), '# Scope\n- Ask before any change to a file.\n- Mark every claim that was not checked.\n- Keep the scope of the request.\n\n# Report\n- Say plainly what failed.\n- Report what was not tested.\n');
  fs.writeFileSync(path.join(project, 'FTH v3.4.md'), '# Scope\n- Ask only before a risky change to a file.\n- Report what was not tested.\n- Keep the scope of the request.\n\n# Report\n- Say plainly what failed.\n- List the files touched at the end.\n');
  Object.assign(process.env, { PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'), PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'), PROMPT_MANAGER_NO_LISTEN: '1', NODE_ENV: 'production' }); delete process.env.GEMINI_API_KEY;
  const asked: any[] = [], askedBodies: any[] = [], answers: Record<string, object> = { changed: { meaning: 'weaker', explanation: 'Chỉ còn hỏi khi rủi ro.' }, lost: { meaning: 'same', explanation: 'Vẫn còn.', quote: 'Câu này AI tự nghĩ ra.' }, added: { meaning: 'new', explanation: 'Riêng của dự án.' }, moved: { meaning: 'same', explanation: 'Chỉ dời chỗ.' } };
  const provider = http.createServer(async (req, res) => {
    let text = ''; for await (const chunk of req) text += chunk; const body = JSON.parse(text), sent = JSON.parse(body.messages.at(-1).content); asked.push(sent); askedBodies.push(body);
    res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ model: 'fixture', choices: [{ message: { content: JSON.stringify({ items: sent.source.differences.map((d: any) => ({ id: d.id, quote: '', ...answers[d.kind] })) }) } }], usage: { total_tokens: 9 } }));
  });
  await new Promise<void>(r => provider.listen(0, '127.0.0.1', r));
  const { startServer } = await import('../server'), server = await startServer({ port: 0 }), base = `http://127.0.0.1:${(server.address() as any).port}`;
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }); context.setDefaultTimeout(8000);
    const page = await context.newPage(), errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(base); await addFolder(page, mine); await page.getByRole('button', { name: /Global v8\.9\.md markdown/ }).click();
    const editor = page.locator('.editor textarea'); await editor.fill('bản nháp'); await goTab(page, 'diff');
    const a = page.getByLabel('Tài liệu A'), b = page.getByLabel('Tài liệu B'), side = (name: string) => page.locator(`.side[data-side=${name}]`), row = (name: string) => page.locator('.tree label', { hasText: name });
    const chosen = async () => Promise.all([a, b].map(s => s.evaluate((el: HTMLSelectElement) => el.selectedOptions[0].text.split(' · ')[0])));

    // A file dragged from each folder: the pair is compared without another click, and the draft in Write is untouched.
    await addFolder(page, project); await row('FTH v3.4').waitFor();
    await row('Global v8.9').dragTo(side('A')); await row('FTH v3.4').dragTo(side('B')); await page.getByTestId('physical-diff').waitFor();
    assert.deepEqual(await chosen(), ['Global v8.9.md', 'FTH v3.4.md']); assert.equal(await editor.inputValue(), 'bản nháp');
    assert.deepEqual(await page.locator('.tree label > b').allInnerTexts(), ['A', 'B']); assert.match(await page.getByTestId('diff-old-head').innerText(), /global › Global v8\.9\.md/);
    // Dropping a file on the other side makes the two change places.
    await row('FTH v3.4').dragTo(side('A')); assert.deepEqual(await chosen(), ['FTH v3.4.md', 'Global v8.9.md']); await row('Global v8.9').dragTo(side('A')); await page.getByTestId('physical-diff').waitFor();

    // Only the differences, by kind.
    const auto = page.getByRole('region', { name: 'Automatic Diff' }), rows = auto.locator('article');
    await page.getByRole('button', { name: 'Automatic Diff', exact: true }).click();
    assert.deepEqual((await auto.locator('.chips button').allInnerTexts()).map(t => t.trim()), ['Đổi 1', 'Mất 1', 'Thêm 1', 'Dời chỗ 1']); assert.equal(await rows.count(), 4);
    await auto.getByRole('button', { name: 'Mất 1' }).click(); assert.equal(await rows.count(), 1); assert.match(await rows.innerText(), /dòng 3 · Scope\s+Mark every claim/);
    // Without an AI the question can still be taken elsewhere, with only what is listed.
    await auto.getByRole('button', { name: 'Ask Agents', exact: true }).click(); await auto.getByText('Chưa kết nối agent nào').waitFor(); await auto.getByRole('button', { name: 'Sao chép câu hỏi' }).click(); await auto.getByRole('status').waitFor();
    const question = await page.evaluate(() => navigator.clipboard.readText()); assert.match(question, /\[d\d\] Chỉ có ở A/); assert.doesNotMatch(question, /\] Đổi/); assert.match(question, /List the files touched/);

    assert.ok((await page.request.post(base + '/api/ai/state', { data: { providers: { openai: { enabled: true, apiKey: 'fixture-key', baseUrl: `http://127.0.0.1:${(provider.address() as any).port}/v1`, defaultModel: 'fixture' } } } })).ok());
    await auto.getByRole('button', { name: 'Ẩn trả lời' }).click(); await auto.getByRole('button', { name: 'Ask Agents', exact: true }).click();
    // ChatGPT through its key, at the quickest level, with an estimate before anything is sent.
    const agent = auto.getByRole('complementary', { name: 'Agent' });
    await agent.getByRole('radio', { name: /ChatGPT/, checked: true }).waitFor(); assert.equal(await agent.getByRole('radio', { name: /Claude/ }).isDisabled(), true);
    await agent.getByText(/Instant/).waitFor(); await agent.getByText(/≈ \d+/).waitFor(); assert.equal(asked.length, 0);
    await auto.getByRole('button', { name: 'Hỏi về 1 chỗ' }).click(); await auto.locator('[data-meaning]').waitFor();
    assert.equal(askedBodies[0].reasoning_effort, 'low'); await agent.getByText('Đã dùng').waitFor();
    assert.deepEqual(asked[0].source.differences.map((d: any) => d.kind), ['lost']); assert.match(asked[0].source.texts.b, /risky/);
    assert.match(await rows.innerText(), /Giữ nguyên\. Vẫn còn\.\s*AI chưa dẫn được nguyên văn/); assert.doesNotMatch(await rows.innerText(), /tự nghĩ ra/);
    await auto.getByRole('button', { name: 'Mất 1' }).click(); await auto.getByRole('button', { name: 'Hỏi về 3 chỗ' }).click(); await page.waitForFunction(() => document.querySelectorAll('[data-meaning]').length === 4);
    assert.deepEqual(asked[1].source.differences.map((d: any) => d.kind).sort(), ['added', 'changed', 'moved']); assert.match(await auto.locator('article[data-kind=changed]').innerText(), /Yếu đi\. Chỉ còn hỏi khi rủi ro/);
    // Advanced: the route, the reasoning level and the size of each call are the person's to set, and the choice sends nothing by itself.
    await advanced(page); await agent.getByRole('radio', { name: 'API', exact: true, checked: true }).waitFor(); assert.equal(await agent.getByRole('radio', { name: 'CLI', exact: true }).isDisabled(), true);
    await agent.getByRole('radio', { name: 'Cao', exact: true }).click(); await agent.getByRole('radio', { name: 'Cao', exact: true, checked: true }).waitFor(); await agent.getByLabel(/Mỗi lần gọi/).fill('5'); await agent.getByText('tối đa 5 chỗ').waitFor(); assert.equal(askedBodies.length, 2);
    await auto.getByRole('button', { name: 'Hỏi về 4 chỗ' }).click(); await page.waitForFunction(() => document.querySelectorAll('[data-meaning]').length === 4);
    assert.deepEqual([askedBodies.length, askedBodies[2].reasoning_effort, askedBodies[2].temperature], [3, 'high', undefined]); await advanced(page);

    // The change belongs to the folder of B, and its changelog opens from here.
    await auto.getByRole('button', { name: 'Ghi Change', exact: true }).click(); await auto.getByRole('status').filter({ hasText: 'Nằm ở thư mục project' }).waitFor(); await auto.getByRole('button', { name: 'Mở Nhật ký' }).click();
    await page.getByRole('region', { name: 'Changelog', exact: true }).getByText('Change đã ghi (1)').waitFor();

    // Drag the splitter; the height, the open folders and the pair come back after a restart.
    await goTab(page, 'diff'); const height = () => side('A').evaluate(el => el.closest('.sides')!.clientHeight), before = await height(), bar = (await page.getByRole('separator', { name: 'Chiều cao khung chọn file' }).boundingBox())!;
    await page.mouse.move(bar.x + 300, bar.y + 8); await page.mouse.down(); await page.mouse.move(bar.x + 300, bar.y - 72, { steps: 4 }); await page.mouse.up(); assert.ok(Math.abs(before - await height() - 80) <= 2, `${before} ${await height()}`);
    const small = await height(); await page.reload(); await row('FTH v3.4').waitFor(); await row('Global v8.9').waitFor(); assert.ok(Math.abs(await height() - small) <= 1);
    await page.locator('.recent button').first().click(); await page.getByTestId('physical-diff').waitFor(); assert.deepEqual(await chosen(), ['Global v8.9.md', 'FTH v3.4.md']);
    await page.getByRole('separator', { name: 'Chiều cao khung chọn file' }).focus(); await page.keyboard.press('ArrowDown'); assert.ok(Math.abs(await height() - small - 24) <= 1);
    // The pair can be reopened even when its folder is not on the list.
    await page.getByRole('button', { name: 'Đóng thư mục project' }).click(); await page.reload(); await row('Global v8.9').waitFor(); assert.equal(await row('FTH v3.4').count(), 0);
    await page.locator('.recent button').first().click(); await page.getByTestId('physical-diff').waitFor(); await row('FTH v3.4').waitFor();

    // Leaving the tab from inside a lifted panel closes it, so the next page takes clicks.
    await page.getByRole('button', { name: 'Automatic Diff', exact: true }).click(); await page.getByRole('button', { name: 'Phóng to khung khác biệt' }).click(); await page.getByRole('button', { name: 'Ghi Change' }).click(); await page.getByRole('button', { name: 'Mở Nhật ký' }).click();
    assert.equal(await page.locator(':popover-open').count(), 0); await goTab(page, 'diff'); assert.equal(await page.locator(':popover-open').count(), 0);

    // An agent without a saved model cannot be asked, and no other agent's model is taken over.
    const anthropic = (enabled: boolean) => page.request.post(base + '/api/ai/state', { data: { providers: { anthropic: { enabled, apiKey: 'fixture-key', baseUrl: `http://127.0.0.1:${(provider.address() as any).port}`, defaultModel: '' } } } }); await anthropic(true);
    await auto.getByRole('button', { name: 'Ask Agents', exact: true }).click(); const box = auto.getByRole('complementary', { name: 'Agent' }); await box.getByRole('radio', { name: /Claude/ }).click();
    await box.getByRole('radio', { name: /Claude/, checked: true }).waitFor(); await auto.getByRole('button', { name: /^Hỏi về/, disabled: true }).waitFor();
    await box.getByRole('radio', { name: /ChatGPT/ }).click(); await auto.getByRole('button', { name: /^Hỏi về/, disabled: false }).waitFor();
    await auto.getByRole('button', { name: 'Ẩn trả lời' }).click(); await anthropic(false);

    // A slow folder does not replace what was picked meanwhile.
    await row('Global v8.9').dragTo(side('B')); await page.getByTestId('differences').waitFor(); assert.equal(await page.getByLabel('Cặp gần đây').locator('option').count(), 3);
    await page.getByRole('button', { name: 'Đóng thư mục global' }).click(); await page.reload(); await page.locator('.files fieldset:enabled').waitFor(); await row('FTH v3.4').waitFor(); assert.equal(await row('Global v8.9').count(), 0);
    await page.route('**/scan', async route => { await new Promise(r => setTimeout(r, 700)); await route.continue(); });
    const forward = page.getByLabel('Cặp gần đây').locator('option', { hasText: /Global.*→.*FTH/ }); await page.getByLabel('Cặp gần đây').selectOption((await forward.getAttribute('value'))!);
    await page.getByLabel('Văn bản dán B').fill('Pasted meanwhile.'); await row('Global v8.9').waitFor(); await page.waitForTimeout(400); assert.deepEqual([await a.inputValue(), await b.inputValue()], ['', '']); assert.equal(await page.getByLabel('Văn bản dán B').inputValue(), 'Pasted meanwhile.'); await page.unroute('**/scan');

    // A corrected limit is used by the preview at once and can be taken back.
    await goTab(page, 'set'); const limits = page.getByRole('region', { name: 'Giới hạn nền tảng' }), claude = limits.locator('li', { hasText: 'Claude · Project' }); assert.equal(await claude.getByRole('spinbutton').inputValue(), '32768'); assert.match(await claude.innerText(), /hãng không công bố/);
    await claude.getByRole('spinbutton').fill('5'); await claude.getByRole('spinbutton').blur(); await claude.getByText('số của bạn, app ghi 32.768').waitFor();
    await claude.getByRole('spinbutton').fill('-3'); await claude.getByRole('spinbutton').blur(); assert.equal(await claude.getByRole('spinbutton').inputValue(), '5');
    await goTab(page, 'edit'); await page.getByRole('button', { name: /FTH v3\.4\.md markdown/ }).click(); await page.getByLabel('Nền tảng xem trước').selectOption('claude-project'); assert.match(await page.getByTestId('preview-checks').innerText(), /\/5 ký tự, vượt giới hạn .*\(số của bạn\)/); await page.getByTestId('preview-overflow').waitFor();
    await goTab(page, 'set'); await claude.getByRole('button').click(); assert.equal(await claude.getByRole('spinbutton').inputValue(), '32768'); await goTab(page, 'edit'); assert.match(await page.getByTestId('preview-checks').innerText(), /\/32\.768 ký tự, còn/);
    // A draft that could not be written once is written again before it is discarded, and discarding then works.
    await page.route('**/draft', route => route.request().method() === 'PUT' ? route.fulfill({ status: 500, json: { error: 'x' } }) : route.continue());
    await editor.fill('bản nháp thứ hai'); await page.getByText('Chưa ghi được bản nháp vào thư mục dữ liệu').waitFor(); page.on('dialog', d => void d.accept());
    await page.getByRole('button', { name: 'Bỏ draft / nạp lại' }).click(); await page.getByText('nên chưa bỏ bản nháp').waitFor(); assert.equal(await editor.inputValue(), 'bản nháp thứ hai');
    await page.unroute('**/draft'); await page.getByRole('button', { name: 'Bỏ draft / nạp lại' }).click(); await page.waitForFunction(() => /^# Scope/.test((document.querySelector('.editor textarea') as HTMLTextAreaElement).value));

    // The folder being written in is gone at the next start: the other folders stay listed.
    await goTab(page, 'diff'); fs.renameSync(project, project + '-away'); fs.renameSync(mine, mine + '-away'); await page.reload(); await page.getByRole('alert').first().waitFor();
    assert.equal(await page.getByRole('group', { name: /^(global|project)$/ }).count(), 2); fs.renameSync(mine + '-away', mine); await page.reload(); await row('Global v8.9').waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); await new Promise<void>(r => server.close(() => r())); await new Promise<void>(r => provider.close(() => r())); }
});
