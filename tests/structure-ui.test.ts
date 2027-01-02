import { language } from './ui-helpers';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, goTab } from './ui-helpers';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-structure-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test(
  'compare browser: a rule that leaves its condition is shown with its place in the outline, and lines the sentences leave out are pointed to',
  { timeout: 100000 },
  async () => {
    const folder = path.join(directory, 'rules');
    fs.mkdirSync(folder);
    fs.writeFileSync(
      path.join(folder, 'core v1.md'),
      '# Scope\n- Nếu tệp đang mở:\n  - Hỏi trước khi sửa.\n- Giữ phạm vi.\n',
    );
    // Bullets of another kind on the last item, which the sentences do not count.
    fs.writeFileSync(
      path.join(folder, 'core v2.md'),
      '# Scope\n- Nếu tệp đang mở:\n- Hỏi trước khi sửa.\n* Giữ phạm vi.\n',
    );
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
    });
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      context.setDefaultTimeout(10000);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await addFolder(page, folder);
      await goTab(page, 'diff');
      for (const name of ['core v1.md', 'core v2.md'])
        await page.getByRole('checkbox', { name: `Chọn so sánh ${name}` }).check();
      const dash = page.getByRole('region', { name: 'Kết quả so sánh' });
      const quiet = dash.getByRole('note');
      await quiet
        .getByText(/Phép so theo dòng thấy 2 dòng đổi mà danh sách theo câu không tính \(A: 4; B: 4\)/)
        .waitFor();
      await dash
        .getByRole('group', { name: 'Cách xem' })
        .getByRole('button', { name: 'Khác biệt', exact: true })
        .click();
      const item = dash.locator('article').first();
      await item
        .getByText('Vị trí trong dàn ý đổi: mục con, lùi 1 cấp → câu hoặc mục ở ngoài cùng.', { exact: false })
        .waitFor();
      assert.equal(await dash.locator('article').count(), 1);
      await dash.getByRole('note').getByRole('button', { name: 'Xem Cả bài' }).click();
      await dash
        .getByRole('group', { name: 'Cách xem' })
        .getByRole('button', { name: 'Cả bài', pressed: true })
        .waitFor();
      // In English the note and the outline speak English.
      await language(page, 'en');
      const shown = page.getByRole('region', { name: 'Comparison result' });
      await shown
        .getByRole('group', { name: 'View' })
        .getByRole('button', { name: 'Differences', exact: true })
        .click();
      await shown
        .locator('article')
        .first()
        .getByText(/Its place in the outline changed: list item nested 1 level deep → top-level text or item\./)
        .waitFor();
      await shown
        .getByRole('note')
        .getByText(/The line diff found 2 changed lines that the list of sentences leaves out/)
        .waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
    }
  },
);
