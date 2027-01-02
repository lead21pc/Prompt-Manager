import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, classicCompare, goTab, saveBoard } from './ui-helpers';
import { fakeCli } from './fake-cli';

test(
  'Prompts from outside: pasted into Compare, checked by hand without AI, then by an installed command-line tool',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-prompt-ui-')),
      root = path.join(directory, 'root'),
      bin = path.join(directory, 'bin'),
      before = process.env.PATH;
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'mine.md'), 'Trả lời ngắn.\nKhông bịa nguồn.\n');
    process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'db.json');
    process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
    process.env.PROMPT_MANAGER_NO_LISTEN = '1';
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    const { startServer } = await import('../server');
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      context.setDefaultTimeout(8000);
      await classicCompare(context);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await goTab(page, 'diff');

      // Two pasted prompts, with no folder registered.
      const a = page.getByLabel('Văn bản dán A'),
        b = page.getByLabel('Văn bản dán B'),
        compare = page.getByRole('button', { name: 'So sánh A/B', exact: true });
      await a.fill('Trả lời ngắn.\nKhông bịa nguồn.');
      assert.equal(await compare.isDisabled(), true);
      await b.fill('Trả lời đầy đủ.\nKhông bịa nguồn.');
      await compare.click();
      await page.getByTestId('physical-diff').waitFor();
      assert.match(await page.getByTestId('diff-old-pane').locator('mark').first().innerText(), /ngắn/);
      assert.equal(await page.getByRole('button', { name: 'Ghi Change' }).count(), 0);
      assert.equal(await b.inputValue(), 'Trả lời đầy đủ.\nKhông bịa nguồn.');
      await page
        .getByRole('region', { name: 'So sánh tài liệu', exact: true })
        .getByRole('button', { name: 'Đổi A/B', exact: true })
        .click();
      assert.match(await a.inputValue(), /đầy đủ/);
      // A file on one side, pasted text on the other; the pasted text survives registering the folder.
      await a.fill('');
      await addFolder(page, root);
      await page.getByLabel('Chọn so sánh mine.md').check();
      assert.equal(await a.count(), 0);
      assert.equal(await b.inputValue(), 'Trả lời ngắn.\nKhông bịa nguồn.');
      await compare.click();
      await page.getByTestId('physical-diff').waitFor();
      assert.match(await page.getByTestId('diff-old-head').innerText(), /mine\.md/);
      assert.match(await page.getByTestId('diff-new-head').innerText(), /Văn bản dán/);

      // No AI is set up, so checking by hand is what opens.
      await goTab(page, 'audit');
      assert.equal(
        await page.getByRole('button', { name: 'Tự kiểm tra', exact: true }).getAttribute('aria-pressed'),
        'true',
      );
      const prompt = 'Luôn trả lời bằng tiếng Việt nhé.\nChào {{tên}}.';
      const paste = page.getByLabel('Dán prompt cần kiểm tra');
      await paste.fill(prompt);
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      const hand = page.getByRole('region', { name: 'Tự kiểm tra', exact: true });
      assert.match(await hand.getByTestId('prompt-measures').innerText(), /\{\{tên\}\}/);
      assert.equal(await hand.locator('[data-question=lost]').count(), 0);
      await hand.locator('[data-question=goal]').getByRole('button', { name: 'Ổn', exact: true }).click();
      await hand.locator('[data-question=blanks]').getByRole('button', { name: 'Có vấn đề', exact: true }).click();
      await hand.getByRole('textbox').fill('Chưa điền tên');
      assert.match(await hand.innerText(), /2\/8 đã xem · 1 vấn đề/);
      await hand.getByRole('button', { name: 'Sao chép kết quả', exact: true }).click();
      await hand.getByRole('status').waitFor();
      const report = await page.evaluate(() => navigator.clipboard.readText());
      assert.match(report, /- \[x\] Không còn chỗ trống bỏ quên: CÓ VẤN ĐỀ\. Chưa điền tên/);
      assert.match(report, /- \[ \] Không có hai câu chống nhau: chưa xem/);
      assert.match(report, /Chưa chạy thử trên model nào/);
      // The same text finds its answers again after a restart; another text starts empty.
      await saveBoard(page);
      await page.reload();
      await goTab(page, 'audit');
      await paste.fill(prompt);
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      await hand.getByText('2/8 đã xem · 1 vấn đề').waitFor();
      await paste.fill('Bản B');
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      await hand.locator('[data-question=lost]').waitFor();
      // Comparing with B holds for that B only: with another B the answer is an earlier check and counts nowhere.
      const lost = hand.locator('[data-question=lost]');
      await lost.getByRole('button', { name: 'Ổn', exact: true }).click();
      await hand.getByText('3/9 đã xem · 1 vấn đề').waitFor();
      await page.getByRole('button', { name: 'Xóa B', exact: true }).click();
      await paste.fill('Bản B khác, có thêm một bảo đảm.');
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      await hand.getByText('2/9 đã xem · 1 vấn đề').waitFor();
      await lost
        .getByRole('note')
        .filter({ hasText: 'Lần kiểm trước: ổn. Từ đó câu hỏi hoặc bản B đã đổi, nên kết quả này không được tính' })
        .waitFor();
      assert.equal(await lost.getByRole('button', { name: 'Ổn', exact: true }).getAttribute('aria-pressed'), 'false');
      // A set of one's own checks, made as a file in the folder, replaces the app's questions; the app points at the words it asks for, and an edit is used once saved.
      const sets = page.getByRole('group', { name: 'Bộ câu hỏi' }).first();
      await sets.getByRole('button', { name: 'Tạo bộ câu hỏi mẫu' }).click();
      const editor = page.locator('.editor textarea');
      await page.waitForFunction(() =>
        /^# Bộ câu hỏi của tôi/.test((document.querySelector('.editor textarea') as HTMLTextAreaElement)?.value || ''),
      );
      assert.ok(fs.existsSync(path.join(root, 'Bộ câu hỏi.checks.md')));
      await goTab(page, 'audit');
      await hand.getByText('0/2 đã xem').waitFor();
      await hand.locator('[data-question=co-loi-thoat-khi-thieu-thong-tin] .scan').waitFor();
      assert.match(
        await hand.locator('[data-question=co-loi-thoat-khi-thieu-thong-tin]').innerText(),
        /App soi được: không thấy từ nào trong: hỏi lại, không biết, ask, \/don.t know\//,
      );
      await goTab(page, 'edit');
      await editor.fill('# Riêng\n## Không xưng hô thân mật\nCấm có: nhé, /\\{\\{/, /(sai/\n');
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByText('Đã lưu').first().waitFor();
      await goTab(page, 'audit');
      await hand.getByText('0/1 đã xem').waitFor();
      await sets.getByText(/Riêng · 1 câu hỏi/).waitFor();
      await sets
        .getByRole('alert')
        .filter({ hasText: '“/(sai/” ở câu “Không xưng hô thân mật” không phải regex hợp lệ.' })
        .waitFor();
      await hand.locator('[data-question=khong-xung-ho-than-mat] .scan').waitFor();
      assert.match(
        await hand.locator('[data-question=khong-xung-ho-than-mat]').innerText(),
        /có từ cấm “nhé” ở dòng 1 · có từ cấm “\/\\\{\\\{\/” ở dòng 2/,
      );
      // Fine under one criterion, then the criterion changes under the same title: the old mark is an earlier check, not a Fine for the new one.
      const own = hand.locator('[data-question=khong-xung-ho-than-mat]');
      await own.getByRole('button', { name: 'Ổn', exact: true }).click();
      await hand.getByText('1/1 đã xem').waitFor();
      await goTab(page, 'edit');
      await editor.fill('# Riêng\n## Không xưng hô thân mật\nCấm có: nhé, nha\n');
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByText('Đã lưu').first().waitFor();
      await goTab(page, 'audit');
      await hand.getByText('0/1 đã xem').waitFor();
      await own
        .getByRole('note')
        .filter({ hasText: /Lần kiểm trước: ổn\. Từ đó câu hỏi (hoặc bản B )?đã đổi/ })
        .waitFor();
      await sets.getByLabel('Bộ câu hỏi').selectOption('');
      await hand.locator('[data-question=lost]').waitFor();
      await page.getByRole('button', { name: 'Xóa A', exact: true }).click();
      await hand.getByText('0/8 đã xem').waitFor();
      await page.getByRole('button', { name: 'Xóa A', exact: true }).click();

      // An installed tool is noticed and used without a key or a restart.
      await goTab(page, 'set');
      const card = page.locator('#provider-card-claude-cli');
      assert.match(await card.locator('summary').innerText(), /chưa thấy|đã thấy/);
      fakeCli(
        bin,
        'claude',
        `const sent = JSON.parse(input.slice(input.indexOf('{'))); console.log(JSON.stringify({ result: JSON.stringify({ findings: [{ finding: 'Quá rộng', classification: 'ambiguity', evidence: sent.source.selections[0].selectedText, impact: 'i', uncertainty: 'u' }] }) }));`,
      );
      await card.locator('summary').click();
      await card.getByLabel('Cho phép dùng').check();
      await page.getByRole('button', { name: 'Lưu kết nối', exact: true }).click();
      await card.getByText('đã thấy trên máy', { exact: true }).waitFor();
      await goTab(page, 'audit');
      await page
        .getByRole('button', { name: 'Nhờ AI kiểm tra', exact: true })
        .and(page.locator('[aria-pressed=true]'))
        .waitFor();
      await paste.fill('Luôn đúng.');
      await page.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      await page.getByLabel('Thao tác LLM', { exact: true }).and(page.locator('select')).selectOption('audit');
      assert.equal(await page.getByLabel('Provider thao tác').inputValue(), 'claude-cli');
      await page.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
      const finding = page.getByTestId('audit-finding');
      await finding.waitFor();
      assert.match(await finding.innerText(), /Quá rộng/);
      assert.doesNotMatch(await finding.innerText(), /không khớp/);
      if (process.env.PROMPT_SCREENSHOT) await page.screenshot({ path: process.env.PROMPT_SCREENSHOT });
      assert.deepEqual(errors, []);
    } finally {
      process.env.PATH = before;
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  },
);
