import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, advanced, goTab } from './ui-helpers';

test(
  'Preview browser: live draft, overflow by plan, formatted view, detection, remembered platform and no file or network side effects',
  { timeout: 60000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-preview-ui-'));
    const root = path.join(directory, 'root');
    fs.mkdirSync(root);
    const original =
      '# Vai trò\n\n- Trả lời ngắn\n\n<rules>giữ thẻ</rules>\n\n![theo dõi](https://tracker.example/x.png)\n';
    fs.writeFileSync(path.join(root, 'ci.md'), original);
    fs.writeFileSync(path.join(root, 'SKILL.md'), '---\nname: audit-ci\ndescription: Kiểm toán\n---\n# Skill\n');
    process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'legacy.json');
    process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
    process.env.PROMPT_MANAGER_NO_LISTEN = '1';
    process.env.NODE_ENV = 'production';
    const { startServer } = await import('../server');
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      const page = await context.newPage(),
        errors: string[] = [],
        outside: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', r => {
        if (!r.url().startsWith(base)) outside.push(r.url());
      });
      await page.goto(base);
      await addFolder(page, root);
      await page.getByRole('button', { name: /ci.md markdown/ }).click();
      const preview = page.getByRole('region', { name: 'Xem trước theo nền tảng' }),
        content = preview.getByTestId('preview-content');
      const select = preview.getByLabel('Nền tảng xem trước'),
        editor = page.getByLabel('Nội dung tài liệu', { exact: true });
      await preview.waitFor();
      assert.equal(await select.inputValue(), 'chatgpt');
      assert.equal(await content.locator('pre').textContent(), original);
      await preview.getByRole('button', { name: 'Đã định dạng' }).click();
      assert.equal(await content.getByRole('heading', { name: 'Vai trò' }).count(), 1);
      assert.match(await content.innerText(), /<rules>giữ thẻ<\/rules>[\s\S]*\[Ảnh: theo dõi\]/);
      assert.equal(await content.locator('img').count(), 0);

      await advanced(page);
      assert.match(
        await page.getByTestId('structure-check').innerText(),
        /dấu xuống dòng LF, có xuống dòng cuối tệp.*SHA-256: `[0-9A-F]{64}`/,
      );
      await preview.getByRole('button', { name: 'Văn bản thô' }).click();
      const draft = 'ă'.repeat(1500) + 'PHẦN VƯỢT';
      await editor.fill(draft);
      assert.equal(await preview.getByTestId('preview-overflow').textContent(), 'PHẦN VƯỢT');
      assert.equal(await preview.locator('[data-level="error"]').count(), 1);
      await preview.getByLabel('Gói giới hạn').selectOption('1');
      assert.equal(await preview.getByTestId('preview-overflow').count(), 0);
      await preview.getByRole('button', { name: 'Sao chép' }).click();
      await preview.getByRole('status').waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), draft);
      assert.equal(fs.readFileSync(path.join(root, 'ci.md'), 'utf8'), original);

      await select.selectOption('gemini-skill');
      await goTab(page, 'edit');
      await page.locator('.files summary', { hasText: 'Khu khác' }).click();
      await page.getByRole('button', { name: /SKILL.md markdown/ }).click();
      await preview.getByTestId('preview-frontmatter').waitFor();
      assert.equal(await select.inputValue(), 'agent-skill');
      assert.match(await preview.getByTestId('preview-frontmatter').innerText(), /audit-ci/);
      await page.reload();
      await page.locator('.files summary', { hasText: 'Khu khác' }).click();
      await page.getByRole('button', { name: /ci.md markdown/ }).click();
      // The reload reopens SKILL.md first, so its preview is already on screen: wait for ci.md to take its place.
      await preview.getByTestId('preview-frontmatter').waitFor({ state: 'detached' });
      assert.equal(await select.inputValue(), 'gemini-skill');
      assert.deepEqual(errors, []);
      assert.deepEqual(outside, []);
      if (process.env.PREVIEW_SCREENSHOT) {
        await select.selectOption('chatgpt');
        await page.screenshot({ path: process.env.PREVIEW_SCREENSHOT });
      }
    } finally {
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
