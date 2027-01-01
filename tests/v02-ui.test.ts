import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { language, saveBoard, addFolder, advanced, goTab } from './ui-helpers';

process.env.PROMPT_MANAGER_NO_LISTEN = '1';
process.env.NODE_ENV = 'production';
delete process.env.GEMINI_API_KEY;
// The server module reads this path once, so all tests in this file share one settings file.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-v02-home-'));
process.env.PROMPT_MANAGER_DB_PATH = path.join(home, 'db.json');
after(() => fs.rmSync(home, { recursive: true, force: true }));
async function open(files: Record<string, string>) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-v02-')),
    root = path.join(directory, 'root');
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
  const { startServer } = await import('../server'),
    server = await startServer({ port: 0 }),
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  assert.equal((server.address() as any).address, '127.0.0.1');
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  context.setDefaultTimeout(8000);
  const page = await context.newPage(),
    errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => void d.accept());
  const close = async () => {
    await browser.close();
    await new Promise<void>(r => server.close(() => r()));
    fs.rmSync(directory, { recursive: true, force: true });
  };
  return { directory, root, base, page, errors, close };
}
const area = async (page: Page, kind: string) => {
  await goTab(page, 'home');
  await page.locator(`[data-area=${kind}]`).click();
  await goTab(page, 'edit');
};
const list = (page: Page) => page.locator('.files > fieldset > .tree').getByRole('button');
const waitUntil = async (what: string, ready: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 60; i++) {
    if (await ready()) return;
    await new Promise(r => setTimeout(r, 100));
  }
  assert.fail(what);
};

test(
  'v0.2 browser: three areas, create and sort files, drafts that survive a cleared browser, recovery, reopening',
  { timeout: 90000 },
  async () => {
    const { root, base, page, errors, close } = await open({
      'Global CI v1.md': '# CI\n- Ngắn gọn.\n',
      'thư prompt.md': 'Viết cho {{tên}}.\n',
      'AGENTS.md': '# Dự án\n',
      'linh tinh.md': 'không rõ\n',
    });
    try {
      await page.goto(base);
      await goTab(page, 'home');
      assert.deepEqual(await page.locator('.dial strong').allInnerTexts(), [
        'Custom Instruction',
        'Prompt / Megaprompt',
        'AGENTS.md',
      ]);
      assert.ok((await page.locator('.dial strong + span').allInnerTexts()).every(caption => caption.length > 20));
      await addFolder(page, root);
      await list(page).first().waitFor();
      await area(page, 'prompt');
      assert.match((await list(page).allInnerTexts()).join('|'), /linh tinh.*thư prompt|thư prompt.*linh tinh/s);
      assert.equal(await list(page).count(), 2);
      assert.equal(await page.locator('.studio-toolbar > strong').innerText(), 'Prompt / Megaprompt');

      // Creating never replaces, and the file goes to the chosen area. Changing the area leaves the file alone.
      const files = page.locator('.files'),
        name = files.getByLabel('Tên file mới'),
        editor = page.locator('.editor textarea');
      await name.fill('thư prompt.md');
      await files.getByRole('button', { name: 'Tạo file' }).click();
      await page.locator('#document-workspace > [role=alert]').waitFor();
      assert.equal(fs.readFileSync(path.join(root, 'thư prompt.md'), 'utf8'), 'Viết cho {{tên}}.\n');
      await name.fill('mới/bài viết');
      await files.getByRole('button', { name: 'Tạo file' }).click();
      await editor.waitFor();
      assert.ok(fs.existsSync(path.join(root, 'mới', 'bài viết.md')));
      await page.getByLabel('Khu của file').selectOption('agents');
      await page.locator('.studio-toolbar > strong', { hasText: 'AGENTS.md' }).waitFor();
      assert.equal(fs.readFileSync(path.join(root, 'mới', 'bài viết.md'), 'utf8'), '');

      // The draft reaches the data folder; clearing the browser store loses nothing, and the file has not changed.
      await area(page, 'ci');
      await list(page).filter({ hasText: 'Global' }).click();
      await page.waitForFunction(() =>
        document.querySelector<HTMLTextAreaElement>('.editor textarea')?.value.includes('Ngắn gọn'),
      );
      await editor.fill('# CI\n- Bản nháp một.\n');
      const id = (await (await page.request.get(base + '/api/local/workspaces')).json()).activeWorkspaceId;
      await waitUntil(
        'the draft must reach the disk',
        async () => (await (await page.request.get(`${base}/api/local/workspaces/${id}/drafts`)).json()).length === 1,
      );
      await page.evaluate(() => {
        for (const key of Object.keys(localStorage))
          if (key !== 'pm-settings' && key !== 'pm-recent') localStorage.removeItem(key);
      });
      await page.reload();
      await page.waitForFunction(() =>
        document.querySelector<HTMLTextAreaElement>('.editor textarea')?.value.includes('Bản nháp một'),
      );
      assert.equal(fs.readFileSync(path.join(root, 'Global CI v1.md'), 'utf8'), '# CI\n- Ngắn gọn.\n');
      await goTab(page, 'home');
      assert.match(await page.locator('.resume').innerText(), /Global CI v1\.md\s+chưa lưu/);
      await page.locator('.resume button').first().click();
      await page.getByRole('button', { name: 'Bỏ draft / nạp lại' }).click();
      await page.waitForFunction(() =>
        document.querySelector<HTMLTextAreaElement>('.editor textarea')?.value.includes('Ngắn gọn'),
      );
      await page.getByRole('button', { name: 'Bản khôi phục' }).click();
      const recovery = page.getByRole('region', { name: 'Bản khôi phục' });
      await recovery.getByRole('button', { name: 'Đưa vào bản nháp' }).click();
      await waitUntil(
        'the recovered draft must reach the editor',
        async () => (await editor.inputValue()) === '# CI\n- Bản nháp một.\n',
      );
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();

      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test(
  'recovery browser: keep the latest draft before replacing it, and refuse a failed restore without changing the editor',
  { timeout: 30000 },
  async () => {
    const { root, base, page, close } = await open({ 'notes.md': 'saved text' });
    try {
      await page.goto(base);
      await addFolder(page, root);
      await list(page).filter({ hasText: 'notes.md' }).click();
      const editor = page.locator('.editor textarea');
      const type = async (text: string) => {
        const saved = page.waitForResponse(
          r => /\/documents\/[^/]+\/draft$/.test(r.url()) && r.request().method() === 'PUT',
        );
        await editor.fill(text);
        await saved;
      };
      await type('EARLIER_DRAFT');
      await type('LATEST_DRAFT');
      await page.getByRole('button', { name: 'Bản khôi phục', exact: true }).click();
      const recovery = page.getByRole('region', { name: 'Bản khôi phục', exact: true }),
        restore = recovery.getByRole('button', { name: 'Đưa vào bản nháp' });
      await page.route('**/draft/restore', route =>
        route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'injected restore failure' }),
        }),
      );
      await restore.click();
      await page.getByRole('alert').filter({ hasText: 'injected restore failure' }).waitFor();
      assert.equal(await editor.inputValue(), 'LATEST_DRAFT');
      await page.unroute('**/draft/restore');
      await restore.click();
      await page.getByRole('status').filter({ hasText: 'Đã đưa bản khôi phục' }).waitFor();
      assert.equal(await editor.inputValue(), 'EARLIER_DRAFT');
      const { activeWorkspaceId } = await (await page.request.get(base + '/api/local/workspaces')).json();
      const { documents } = await (
        await page.request.post(`${base}/api/local/workspaces/${activeWorkspaceId}/scan`, { data: {} })
      ).json();
      const id = documents[0].id,
        copies = await (await page.request.get(`${base}/api/local/documents/${id}/recovery`)).json();
      assert.ok(copies.some((c: any) => c.content === 'LATEST_DRAFT'));
      await page.evaluate(id => localStorage.removeItem(`document-draft-${id}`), id);
      await page.reload();
      await page.waitForFunction(
        () => document.querySelector<HTMLTextAreaElement>('.editor textarea')?.value === 'EARLIER_DRAFT',
      );
      await page.getByRole('button', { name: 'Bản khôi phục', exact: true }).click();
      await recovery
        .getByLabel('Chọn bản khôi phục')
        .selectOption(copies.find((c: any) => c.content === 'LATEST_DRAFT').id);
      await restore.click();
      await page.getByRole('status').filter({ hasText: 'Đã đưa bản khôi phục' }).waitFor();
      assert.equal(await editor.inputValue(), 'LATEST_DRAFT');
      assert.equal(fs.readFileSync(path.join(root, 'notes.md'), 'utf8'), 'saved text');
    } finally {
      await close();
    }
  },
);

test(
  'regex browser: a timed-out own check and comparison filter leave the window responsive and the next expression usable',
  { timeout: 30000 },
  async () => {
    const { root, base, page, errors, close } = await open({
      'slow.checks.md': '# Slow\n## Slow\nMust have: /^a*a*a*a*b$/',
      'safe.checks.md': '# Safe\n## Safe\nMust have: /^a+!$/',
    });
    const text = 'a'.repeat(2000) + '!';
    try {
      await page.goto(base);
      await addFolder(page, root);
      await goTab(page, 'audit');
      await page.getByLabel('Dán prompt cần kiểm tra').fill(text);
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      const checks = page.getByRole('group', { name: 'Bộ câu hỏi' }).first(),
        hand = page.getByRole('region', { name: 'Tự kiểm tra', exact: true });
      await checks.getByLabel('Bộ câu hỏi').selectOption({ label: 'slow.checks.md' });
      await hand.getByRole('alert').filter({ hasText: 'Phép soát regex mất quá nhiều thời gian' }).waitFor();
      await language(page, 'en');
      await page
        .getByRole('region', { name: 'Check by hand', exact: true })
        .getByRole('alert')
        .filter({ hasText: 'The regex check took too long' })
        .waitFor();
      await language(page, 'vi');
      await checks.getByLabel('Bộ câu hỏi').selectOption({ label: 'safe.checks.md' });
      await hand.locator('.scan').waitFor();
      assert.match(await hand.locator('.scan').innerText(), /dòng 1/);
      assert.equal(await hand.getByRole('alert').count(), 0);
      await goTab(page, 'diff');
      await page.getByLabel('Văn bản dán A').fill(text);
      await page.getByLabel('Văn bản dán B').fill(text + 'b');
      await page.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
      await page.getByRole('region', { name: 'Kết quả so sánh' }).waitFor();
      await advanced(page);
      await page.getByRole('button', { name: 'Kỹ thuật', exact: true }).click();
      const tech = page.getByTestId('technical');
      await tech.getByLabel('Lọc bằng regex').fill('^a*a*a*a*b$');
      await tech.getByRole('alert').filter({ hasText: 'Phép soát regex mất quá nhiều thời gian' }).waitFor();
      await tech.getByLabel('Lọc bằng regex').fill('b$');
      await tech.getByText(/Khớp 1 \/ 1 chỗ/).waitFor();
      assert.equal(await tech.getByRole('alert').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await close();
    }
  },
);

test('v0.2 browser: version tree, core drift, any two versions', { timeout: 90000 }, async () => {
  const core = '- Không bịa nguồn, số liệu hay trích dẫn.\n- Nói rõ điều gì đã được kiểm chứng.\n';
  const { root, base, page, errors, close } = await open({
    'Global CI v1.0.md': core,
    'Global CI v1.1.md': core + '- Tách suy luận khỏi điều đã biết.\n',
    'Shop CI v1.0.md': core + '- Giá luôn ghi kèm đơn vị tiền tệ.\n',
  });
  try {
    await page.goto(base);
    await addFolder(page, root);
    await list(page).first().waitFor();
    await area(page, 'ci');
    await goTab(page, 'ver');
    const tree = page.getByRole('region', { name: 'Cây phiên bản' }),
      detail = page.getByTestId('version-detail');
    const record = async (file: string, target: string, line: string) => {
      await tree.getByRole('button', { name: 'Ghi phiên bản', exact: true }).click();
      const form = tree.getByRole('form', { name: 'Ghi phiên bản' });
      await form.getByLabel('File của phiên bản').selectOption({ label: file });
      assert.equal(await form.getByLabel('Tên phiên bản').inputValue(), /v[\d.]+(?=\.md)/.exec(file)![0]);
      await form.getByLabel('Dùng ở').selectOption(target);
      await form.getByLabel('Dòng phiên bản').fill(line);
      await form.getByRole('button', { name: 'Ghi bản này' }).click();
      await form.waitFor({ state: 'detached' });
    };
    await record('Global CI v1.0.md', 'chatgpt:paid', '');
    await record('Shop CI v1.0.md', 'chatgpt-project', 'Shop');
    await detail.getByLabel('Phần core lấy từ').selectOption({ index: 1 });
    const report = page.getByTestId('core-report');
    await report.getByText('vẫn là bản core mới nhất').waitFor();
    assert.match(await report.innerText(), /2\/2/);
    await record('Global CI v1.1.md', 'chatgpt:paid', '');
    // The new one takes over within its own line only.
    assert.deepEqual((await tree.locator('.line li').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).sort(), [
      'v1.0 Đang dùng',
      'v1.0 Đã thay',
      'v1.1 Đang dùng',
    ]);
    await tree.locator('.line', { hasText: 'Shop' }).getByRole('button').click();
    await report.getByText('Core đã lệch').waitFor();
    await report.locator('summary', { hasText: 'Core mới có' }).click();
    assert.match(await report.innerText(), /Tách suy luận khỏi điều đã biết/);
    for (const box of await tree.getByRole('checkbox').all()) await box.check();
    assert.equal(await tree.getByRole('checkbox', { checked: true }).count(), 2);
    await tree.getByRole('button', { name: 'So hai bản', exact: true }).click();
    await page.getByTestId('version-diff').getByTestId('physical-diff').waitFor();
    assert.equal(fs.readFileSync(path.join(root, 'Global CI v1.0.md'), 'utf8'), core);
    assert.deepEqual(errors, []);
  } finally {
    await close();
  }
});

test(
  'v0.2 browser: fill, copy, run into A and B, compare; outline and part-by-part check of a megaprompt',
  { timeout: 90000 },
  async () => {
    const section = (i: number) =>
        `# Phần ${i}\n${Array.from({ length: 150 }, (_, j) => `- Quy tắc số ${i}-${j}: nội dung riêng của câu này, đủ dài để tính.`).join('\n')}\n`,
      mega = Array.from({ length: 7 }, (_, i) => section(i + 1)).join('\n');
    assert.ok(mega.length > 48000);
    const { root, base, page, errors, close } = await open({
      'thư prompt.md':
        '# Việc\nChào {{tên}} về {{món}}.\n- Mỗi câu không dài quá hai mươi chữ.\n# Nhắc\n- Mỗi câu không dài quá hai mươi chữ.\n',
      'mega prompt.md': mega,
      'riêng.checks.md': '# Riêng\n## Có lối thoát\nCần có: hỏi lại\n',
    });
    const sent: string[] = [];
    let broken = true,
      audits = 0,
      last: any;
    const provider = http.createServer(async (req, res) => {
      let text = '';
      for await (const chunk of req) text += chunk;
      const content: string = JSON.parse(text).messages.at(-1).content;
      let answer = `Trả lời ${sent.length + 1}: chào chị Lan`;
      if (content.startsWith('{')) {
        const payload = JSON.parse(content),
          part = payload.source.selections[0].selectedText as string;
        audits++;
        last = payload;
        assert.ok(mega.includes(part));
        answer =
          audits === 2 && broken
            ? 'không phải JSON'
            : JSON.stringify({
                findings: [
                  {
                    finding: `Phát hiện ở ${/# Phần \d/.exec(part)?.[0]}`,
                    classification: 'ambiguity',
                    evidence: part.slice(0, 12),
                    impact: 'i',
                    uncertainty: 'u',
                  },
                ],
              });
      } else sent.push(content);
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({ model: 'fixture', choices: [{ message: { content: answer } }], usage: { total_tokens: 9 } }),
      );
    });
    await new Promise<void>(r => provider.listen(0, '127.0.0.1', r));
    try {
      await page.request.post(base + '/api/ai/state', {
        data: {
          providers: {
            openai: {
              enabled: true,
              apiKey: 'fixture-key',
              baseUrl: `http://127.0.0.1:${(provider.address() as any).port}/v1`,
              defaultModel: 'fixture',
            },
          },
        },
      });
      await page.goto(base);
      await addFolder(page, root);
      await area(page, 'prompt');
      await list(page).filter({ hasText: 'thư prompt' }).click();
      const side = page.locator('.side-pane');
      await side.getByLabel('tên', { exact: true }).fill('chị Lan');
      assert.match(await side.innerText(), /còn trống: món/);
      await side.getByLabel('món', { exact: true }).fill('trà');
      await side.getByRole('button', { name: 'Sao chép prompt đã điền' }).click();
      await side.getByRole('status').waitFor();
      const filled = await page.evaluate(() => navigator.clipboard.readText());
      assert.match(filled, /Chào chị Lan về trà\./);
      await side.getByRole('button', { name: 'Chạy thử' }).click();
      await side.getByRole('button', { name: 'Chạy vào A' }).click();
      await page.waitForFunction(
        () => (document.querySelector('[aria-label="Câu trả lời A"]') as HTMLTextAreaElement)?.value,
      );
      await side.getByRole('button', { name: 'Chạy vào B' }).click();
      await page.waitForFunction(
        () => (document.querySelector('[aria-label="Câu trả lời B"]') as HTMLTextAreaElement)?.value,
      );
      assert.deepEqual(
        sent,
        [filled, filled].map(t => t.replace(/\r\n/g, '\n')),
      );
      await side.getByLabel('Câu trả lời cần có').fill('CHỊ LAN\nxin lỗi');
      assert.deepEqual(await side.getByTestId('expect-A').allInnerTexts(), ['✓ CHỊ LAN', '✕ xin lỗi · không thấy']);
      await side.getByRole('button', { name: 'So hai câu trả lời' }).click();
      await side.getByTestId('physical-diff').waitFor();
      await side.getByRole('button', { name: 'Dàn ý' }).click();
      assert.match(await side.innerText(), /Câu giống nhau · 1[\s\S]*Trùng nguyên câu/);
      assert.equal(fs.readFileSync(path.join(root, 'thư prompt.md'), 'utf8').includes('{{tên}}'), true);

      await list(page).filter({ hasText: 'mega' }).click();
      await page.waitForFunction(() =>
        document.querySelector<HTMLTextAreaElement>('.editor textarea')?.value.includes('Phần 7'),
      );
      await goTab(page, 'audit');
      await page.getByRole('button', { name: 'Lấy cả file đang mở' }).click();
      const parts = page.getByRole('region', { name: 'Kiểm từng phần' }),
        progress = parts.getByTestId('parts-progress');
      await parts.getByRole('button', { name: /^Kiểm \d+ phần$/ }).click();
      const total = Number(/\/(\d+)/.exec(await progress.innerText())![1]);
      assert.ok(total > 2);
      await parts.getByRole('button', { name: 'Chạy lại phần lỗi' }).waitFor();
      assert.match(await progress.innerText(), new RegExp(`${total - 1}/${total} phần`));
      assert.equal(audits, total);
      broken = false;
      await parts.getByRole('button', { name: 'Chạy lại phần lỗi' }).click();
      await progress.filter({ hasText: `${total}/${total} phần · ${total} phát hiện` }).waitFor();
      assert.equal(audits, total + 1);
      assert.equal(last.checks, undefined);
      await parts.getByText(/Theo các câu hỏi của app/).waitFor();
      // Another extra request: the parts checked before are an earlier check, counted nowhere, and every part is checked again with the new request.
      await page.getByLabel('Yêu cầu bổ sung', { exact: true }).fill('Chú ý phần 3.');
      await progress.filter({ hasText: `0/${total} phần · 0 phát hiện` }).waitFor();
      await parts
        .getByRole('note')
        .filter({ hasText: `${total} phần có kết quả của lần kiểm trước` })
        .waitFor();
      await parts.getByText('kết quả của lần kiểm trước, không tính').first().waitFor();
      await parts.getByRole('button', { name: `Kiểm lại ${total} phần` }).click();
      await progress.filter({ hasText: `${total}/${total} phần · ${total} phát hiện` }).waitFor();
      assert.equal(audits, 2 * total + 1);
      assert.match(last.userRequest, /^Chú ý phần 3\./);
      // A set of one's own checks goes with every part, and choosing it makes the parts checked without it an earlier check too.
      await page.getByLabel('Thao tác LLM', { exact: true }).and(page.locator('select')).selectOption('audit');
      await page
        .getByRole('group', { name: 'Bộ câu hỏi' })
        .first()
        .getByLabel('Bộ câu hỏi')
        .selectOption({ label: 'riêng.checks.md' });
      await parts.getByText('Theo bộ câu hỏi riêng.checks.md.', { exact: false }).waitFor();
      await progress.filter({ hasText: `0/${total} phần` }).waitFor();
      await parts.getByRole('button', { name: `Kiểm lại ${total} phần` }).click();
      await progress.filter({ hasText: `${total}/${total} phần · ${total} phát hiện` }).waitFor();
      assert.equal(audits, 3 * total + 1);
      assert.deepEqual(
        last.checks.map((c: any) => c.ask),
        ['Có lối thoát'],
      );
      assert.deepEqual(errors, []);
    } finally {
      await new Promise<void>(r => provider.close(() => r()));
      await close();
    }
  },
);
