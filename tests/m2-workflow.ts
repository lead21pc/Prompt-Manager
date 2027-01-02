import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import type { Page } from 'playwright';
import { addFolder, advanced, goHistory, goTab } from './ui-helpers';

export async function providerFixture() {
  const calls: any[] = [];
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text),
      payload = JSON.parse(body.messages.at(-1).content);
    calls.push(payload);
    const results = {
      explain: { summary: 'Giải thích fixture', details: [], uncertainties: [] },
      audit: { findings: [{ finding: 'Fixture finding', evidence: '😀', impact: 'local', uncertainty: 'unknown' }] },
      improve: { replacement: 'đề xuất mới', rationale: 'Fixture rationale', preservedConstraints: [] },
      predict: {
        observedChanges: ['old → new'],
        semanticEffects: ['constraint'],
        predictedEffects: ['Có thể đổi hành vi'],
        uncertainties: ['Chưa kiểm chứng'],
      },
    };
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        model: 'actual-fixture',
        choices: [{ message: { content: JSON.stringify(results[payload.operation as keyof typeof results]) } }],
        usage: { total_tokens: 9 },
      }),
    );
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  return {
    calls,
    baseUrl: `http://127.0.0.1:${(server.address() as any).port}/v1`,
    close: () => new Promise<void>(r => server.close(() => r())),
  };
}
export async function m2Flow(page: Page, base: string, root: string, baseUrl: string) {
  const file = path.join(root, 'source.md'),
    original = '# Heading\nXin 😀 chào\n# Other\nprivate section\n';
  fs.writeFileSync(file, original);
  fs.writeFileSync(path.join(root, 'other.md'), '# Heading\nchanged wording\n');
  const post = async (route: string, body: unknown) => {
    const res = await page.request.post(base + route, { data: body });
    assert.ok(res.ok(), await res.text());
    return res.json();
  };
  await post('/api/ai/state', {
    providers: { openai: { enabled: true, apiKey: 'fixture-key-only', baseUrl, defaultModel: 'fixture-model' } },
  });
  await page.goto(base);
  await addFolder(page, root);
  await page.getByRole('button', { name: /source.md markdown/ }).click();
  await advanced(page);
  const panel = page.getByRole('region', { name: 'Thao tác LLM', exact: true });
  const editor = page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true });
  await goTab(page, 'audit');
  await panel.getByLabel('Provider thao tác').selectOption('openai');
  await panel.getByLabel('Model thao tác').fill('fixture-model');
  // Passages are selected where the text is, then used in Audit.
  const highlight = async (needle: string, snapshot = false) => {
    await (snapshot ? goHistory(page) : goTab(page, 'edit'));
    const area = snapshot ? page.getByLabel('Nội dung snapshot', { exact: true }) : editor;
    await area.evaluate((el: HTMLTextAreaElement, needle) => {
      const start = el.value.indexOf(needle);
      el.focus();
      el.setSelectionRange(start, start + needle.length);
      el.dispatchEvent(new Event('select', { bubbles: true }));
    }, needle);
    await area.press('Shift');
    await goTab(page, 'audit');
  };
  const keep = async (text: string) => {
    await highlight(text);
    await panel.getByRole('button', { name: 'Giữ vùng chọn', exact: true }).click();
  };
  const run = async (operation: string) => {
    await panel.getByLabel('Thao tác LLM', { exact: true }).selectOption(operation);
    await panel.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
    await panel.getByTestId('operation-output').waitFor();
  };
  await keep('😀');
  await keep('chào');
  assert.match(await panel.getByTestId('selection-0').innerText(), /😀/);
  assert.match(await panel.getByTestId('selection-1').innerText(), /chào/);
  assert.equal(await panel.getByRole('button', { name: 'Giữ vùng chọn', exact: true }).isDisabled(), true);
  await highlight('Xin');
  await panel.getByRole('button', { name: 'Thay A', exact: true }).click();
  assert.match(await panel.getByTestId('selection-0').innerText(), /Xin/);
  await highlight('😀');
  await panel.getByRole('button', { name: 'Thay B', exact: true }).click();
  assert.match(await panel.getByTestId('selection-1').innerText(), /😀/);
  await run('explain');
  assert.match(await panel.getByTestId('operation-output').innerText(), /Giải thích fixture/);
  await run('audit');
  assert.match(
    await panel.getByTestId('operation-output').innerText(),
    /chưa kiểm chứng hành vi[\s\S]*Chưa phân loại · Fixture finding/,
  );
  await panel.getByRole('button', { name: 'Xóa B', exact: true }).click();
  await run('improve');
  await panel.getByRole('button', { name: 'Xem trước thay thế', exact: true }).click();
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  await panel.getByRole('button', { name: 'Áp dụng vào draft', exact: true }).click();
  await page.waitForFunction(() =>
    (document.querySelector('[aria-label="Nội dung tài liệu"]') as HTMLTextAreaElement).value.includes('đề xuất mới'),
  );
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(await editor.inputValue(), original.replace('Xin', 'đề xuất mới'));
  await goTab(page, 'edit');
  await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
  assert.equal(fs.readFileSync(file, 'utf8'), original.replace('Xin', 'đề xuất mới'));
  await goTab(page, 'audit');
  await panel.getByRole('button', { name: 'Xóa A', exact: true }).click();
  await goHistory(page);
  await page.getByRole('button', { name: 'Đọc snapshot cũ', exact: true }).click();
  await page.getByText('Chọn đoạn trong snapshot', { exact: true }).click();
  await highlight('Xin', true);
  await panel.getByRole('button', { name: 'Giữ vùng chọn', exact: true }).click();
  await run('improve');
  await panel.getByRole('button', { name: 'Xem trước thay thế', exact: true }).click();
  assert.equal(await panel.getByRole('button', { name: 'Áp dụng vào draft', exact: true }).isDisabled(), true);
  await panel.getByRole('button', { name: 'Xóa A', exact: true }).click();
  await keep('😀');
  await run('improve');
  await panel.getByRole('button', { name: 'Xem trước thay thế', exact: true }).click();
  fs.appendFileSync(file, 'external');
  await panel.getByRole('button', { name: 'Áp dụng vào draft', exact: true }).click();
  await panel.getByRole('alert').filter({ hasText: /đã cũ/ }).waitFor();
  await goTab(page, 'edit');
  assert.equal(await editor.inputValue(), original.replace('Xin', 'đề xuất mới'));
  await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
  await goTab(page, 'audit');
  await panel.getByRole('status').filter({ hasText: /đã cũ/ }).waitFor();
  assert.equal(await panel.getByRole('button', { name: 'Chạy thao tác', exact: true }).isDisabled(), true);
  await panel.getByRole('button', { name: 'Xóa A', exact: true }).click();
  await goTab(page, 'edit');
  await page.getByRole('button', { name: 'Mở lại file', exact: true }).click();
  await page.waitForFunction(() =>
    (document.querySelector('[aria-label="Nội dung tài liệu"]') as HTMLTextAreaElement).value.endsWith('external'),
  );
  await keep('😀');
  // Hold a real operation response, clear selection and run again before releasing it.
  let release!: () => void, intercepted!: () => void;
  const gate = new Promise<void>(r => {
      release = r;
    }),
    started = new Promise<void>(r => {
      intercepted = r;
    });
  let first = true;
  await page.route('**/api/local/llm-operation', async route => {
    if (!first) return route.continue();
    first = false;
    const response = await route.fetch();
    intercepted();
    await gate;
    await route.fulfill({ response });
  });
  await panel.getByLabel('Thao tác LLM', { exact: true }).selectOption('explain');
  await panel.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
  await started;
  await panel.getByRole('button', { name: 'Xóa A', exact: true }).click();
  await keep('chào');
  await run('audit');
  release();
  await page.unrouteAll({ behavior: 'wait' });
  assert.match(await panel.getByTestId('operation-output').innerText(), /Fixture finding/);
  await goTab(page, 'diff');
  await page.getByLabel('Chọn so sánh source.md', { exact: true }).check();
  await page.getByLabel('Chọn so sánh other.md', { exact: true }).check();
  await page.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
  await page.getByRole('button', { name: 'Dùng vùng thay đổi cho LLM', exact: true }).click();
  await panel.getByRole('button', { name: /Dùng vùng thay đổi đang chọn/ }).click();
  await run('predict');
  assert.match(await panel.innerText(), /Dự đoán, chưa kiểm chứng/);
  const second = path.join(root, 'second-workspace');
  fs.mkdirSync(second);
  await goTab(page, 'edit');
  await addFolder(page, second);
  await page.locator('.files').getByLabel('Workspace đã đăng ký').selectOption({ label: second });
  await page.waitForFunction(() => !document.querySelector('[aria-label="Nội dung tài liệu"]'));
  assert.equal(await panel.getByTestId('selection-0').count(), 0);
  assert.equal(await panel.getByTestId('operation-result').count(), 0);
}
