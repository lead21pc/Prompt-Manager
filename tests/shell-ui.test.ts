import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { addFolder, advanced, classicCompare, goTab, language, saveBoard } from './ui-helpers';
import { addModule, connectInput, drawer, closeDrawer, focusModule, moduleView } from './graph-helpers';
import type { Tab } from './ui-helpers';

test(
  'canvas language: selected language, controls and A/B connections switch without resetting module state',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-canvas-language-')),
      root = path.join(directory, 'root');
    fs.mkdirSync(root);
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { startServer, localWorkspaceApi } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`,
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }),
        errors: string[] = [];
      page.setDefaultTimeout(8000);
      page.on('pageerror', e => errors.push(e.message));
      await page.request.post(`${base}/api/local/workspaces`, { data: { rootPath: root } });
      await page.goto(base);
      await page.locator('#rail').waitFor();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      const a = await addModule(page, 'source');
      await moduleView(page, a).locator('textarea').fill('Nguồn A do người dùng nhập');
      const b = await addModule(page, 'source');
      await moduleView(page, b).locator('textarea').fill('Nguồn B do người dùng nhập');
      const diff = await addModule(page, 'diff');
      await connectInput(page, diff, 'A', a);
      await connectInput(page, diff, 'B', b);
      await moduleView(page, diff).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
      const result = moduleView(page, diff).locator('.module-comparison > [role=status]');
      await result.waitFor();
      const editor = await addModule(page, 'editor'),
        textarea = moduleView(page, editor).locator('textarea').first();
      await textarea.fill('Bản nháp giữ nguyên khi đổi ngôn ngữ');
      const element = await textarea.elementHandle();
      const config = await addModule(page, 'config');
      await moduleView(page, config).getByLabel('Tên cấu hình', { exact: true }).fill('Tên cấu hình của tôi');
      let navigations = 0;
      page.on('framenavigated', () => navigations++);
      for (const lang of ['en', 'vi', 'en'] as const) {
        await language(page, lang);
        await drawer(page, 'set');
        assert.equal(
          await page
            .getByRole('button', { name: lang === 'en' ? 'English' : 'Tiếng Việt', exact: true })
            .getAttribute('aria-pressed'),
          'true',
        );
        assert.equal(
          await page
            .getByRole('button', { name: lang === 'en' ? 'Tiếng Việt' : 'English', exact: true })
            .getAttribute('aria-pressed'),
          'false',
        );
        assert.equal(await page.locator('html').getAttribute('lang'), lang);
        await closeDrawer(page);
        const controls = page.locator('.react-flow__controls');
        assert.deepEqual(
          await controls
            .locator('button')
            .evaluateAll(ns => ns.map(n => [n.getAttribute('aria-label'), n.getAttribute('title')])),
          (lang === 'en' ? ['Zoom In', 'Zoom Out', 'Fit View'] : ['Phóng to', 'Thu nhỏ', 'Vừa khung canvas']).map(
            label => [label, label],
          ),
        );
        await focusModule(page, diff);
        const labels = await moduleView(page, diff)
          .locator('.module-connections > label')
          .evaluateAll(ns =>
            ns.map(n =>
              [...n.childNodes]
                .filter(c => c.nodeType === 3)
                .map(c => c.textContent)
                .join(''),
            ),
          );
        assert.deepEqual(labels, lang === 'en' ? ['A · complete', 'B · complete'] : ['A · đầy đủ', 'B · đầy đủ']);
        assert.match(await result.innerText(), lang === 'en' ? /Compared/ : /Đã phân giải/);
        // A/B also stay distinct when choosing an output of another Compare module.
        const trial = page.locator('[data-node-instance="trial"]');
        if (!(await trial.count())) await addModule(page, 'trial');
        else await focusModule(page, 'trial');
        const options = await moduleView(page, 'trial')
          .getByLabel(lang === 'en' ? 'Input A' : 'Đầu vào A', { exact: true })
          .locator('option')
          .allTextContents();
        assert.ok(options.some(s => s.endsWith(lang === 'en' ? 'A · complete' : 'A · đầy đủ')));
        assert.ok(options.some(s => s.endsWith(lang === 'en' ? 'B · complete' : 'B · đầy đủ')));
        await focusModule(page, editor);
        assert.equal(await textarea.inputValue(), 'Bản nháp giữ nguyên khi đổi ngôn ngữ');
        assert.equal(await textarea.evaluate((node, original) => node === original, element), true);
        await focusModule(page, config);
        assert.equal(
          await moduleView(page, config)
            .getByLabel(lang === 'en' ? 'Configuration name' : 'Tên cấu hình', { exact: true })
            .inputValue(),
          'Tên cấu hình của tôi',
        );
      }
      assert.equal(navigations, 0);
      await saveBoard(page);
      page.once('dialog', d => d.accept());
      await page.reload();
      await page.locator('#rail').waitFor();
      await drawer(page, 'set');
      assert.equal(
        await page.getByRole('button', { name: 'English', exact: true }).getAttribute('aria-pressed'),
        'true',
      );
      await closeDrawer(page);
      await focusModule(page, editor);
      assert.equal(
        await moduleView(page, editor).locator('textarea').first().inputValue(),
        'Bản nháp giữ nguyên khi đổi ngôn ngữ',
      );
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);

test(
  'Shell browser: instant VI/EN with an open draft and a visible error, remembered settings, hidden tabs, AI settings, every desktop size',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-shell-ui-')),
      root = path.join(directory, 'root');
    fs.mkdirSync(root);
    const file = path.join(root, 'ci.md'),
      long = Array.from(
        { length: 60 },
        (_, i) => `- Quy tắc ${i}: ${'nội dung dài để dòng này phải xuống hàng nhiều lần '.repeat(6)}`,
      ).join('\n');
    fs.writeFileSync(file, `# Vai trò\n${long}\ncâu cần tìm ở cuối\n`);
    fs.writeFileSync(path.join(root, 'b.md'), '# Khác\n');
    process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'db.json');
    process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
    process.env.PROMPT_MANAGER_NO_LISTEN = '1';
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server');
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      await classicCompare(context);
      context.setDefaultTimeout(8000);
      const page = await context.newPage(),
        errors: string[] = [],
        outside: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      context.on('request', r => {
        if (!r.url().startsWith(base)) outside.push(r.url());
      });
      await page.goto(base);
      await addFolder(page, root);
      await page.getByRole('button', { name: /ci.md markdown/ }).click();
      const editor = page.locator('.editor textarea'),
        rail = page.locator('#rail'),
        css = (name: string) =>
          page.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n), name);
      assert.ok(
        (await page.evaluate(async () => (await document.fonts.load('16px "Be Vietnam Pro"', 'Tiếng Việt')).length)) >=
          2,
        'the bundled font must cover Vietnamese',
      );

      // A search hit far down a wrapped document must end up visible, not just selected.
      await page.getByLabel('Tìm nội dung').fill('câu cần tìm');
      await page.getByRole('button', { name: 'Tìm', exact: true }).click();
      await page.getByRole('button', { name: /ci.md:62/ }).click();
      await page.waitForFunction(() => {
        const a = document.querySelector<HTMLTextAreaElement>('textarea[data-document]')!;
        return (
          a.value.slice(a.selectionStart, a.selectionEnd) === 'câu cần tìm ở cuối' &&
          a.scrollTop > a.scrollHeight - a.clientHeight - 60
        );
      });

      // Unsaved text plus a server error stay in place while every label and the error change language.
      await editor.fill('bản nháp chưa lưu');
      fs.writeFileSync(file, 'đổi từ bên ngoài');
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      const alert = page.locator('.module-editor > [role=alert]');
      await alert.filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
      let reloads = 0;
      page.on('framenavigated', () => {
        reloads++;
      });
      await language(page, 'en');
      assert.match(await alert.innerText(), /The file was changed outside the app\. Your draft is kept/);
      assert.equal(await editor.inputValue(), 'bản nháp chưa lưu');
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
      assert.deepEqual(
        await rail.locator(':scope > button').evaluateAll(buttons => buttons.map(b => b.getAttribute('aria-label'))),
        ['Modules', 'Template', 'Documents', 'Workspace', 'Changelog', 'Library', 'Plugin', 'Settings'],
      );
      // Nothing on any screen, in either mode, stays Vietnamese except the text the person wrote.
      for (const mode of ['Hide details', 'Show details']) {
        await drawer(page, 'set');
        await page.getByRole('checkbox', { name: 'Show details', exact: true }).setChecked(mode === 'Show details');
        await closeDrawer(page);
        for (const tab of ['home', 'edit', 'diff', 'audit', 'log', 'ver', 'lib', 'set'] as Tab[]) {
          await goTab(page, tab);
          const left = await page.evaluate(() => {
            const vietnamese = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i,
              found: string[] = [];
            for (const el of document.querySelectorAll<HTMLElement>('#pm *')) {
              if (
                !el.checkVisibility() ||
                el.closest('.preview, blockquote, textarea, .hit, #switches, [aria-label="Ngôn ngữ / Language"]')
              )
                continue;
              const own = [...el.childNodes]
                .filter(n => n.nodeType === 3)
                .map(n => n.textContent)
                .join(' ');
              for (const text of [own, el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.title])
                if (text && vietnamese.test(text)) found.push(text);
            }
            return found;
          });
          assert.deepEqual(left, [], `${mode} ${tab}`);
        }
      }
      await language(page, 'vi');
      await goTab(page, 'edit');
      await alert.filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
      assert.equal(await editor.inputValue(), 'bản nháp chưa lưu');
      assert.equal(reloads, 0);

      // Simple mode hides measurements, never the safety messages.
      await page.getByTestId('structure-check').waitFor();
      await drawer(page, 'set');
      await page.getByRole('checkbox', { name: 'Hiện chi tiết', exact: true }).uncheck();
      await closeDrawer(page);
      assert.equal(await page.getByTestId('structure-check').count(), 0);
      assert.equal(await alert.isVisible(), true);

      await goTab(page, 'set');
      const settings = page.getByTestId('settings');
      await settings.getByRole('button', { name: 'Tối', exact: true }).click();
      await settings.getByRole('button', { name: 'Rêu' }).click();
      await settings.getByRole('button', { name: 'Cam / xanh dương' }).click();
      await settings.getByRole('button', { name: '125%' }).click();
      await settings.getByLabel('Cỡ chữ').fill('19');
      await settings.getByRole('checkbox', { name: 'Thư viện' }).uncheck();
      page.once('dialog', d => d.accept());
      await page.reload();
      await settings.waitFor(); // Same tab after a restart.
      assert.deepEqual(
        [await css('--brand'), await css('--del'), await css('--zoom'), await css('--fs')],
        ['#1f5a3c', '#e06a00', '1.25', '19px'],
      );
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
      assert.equal(await rail.locator('[data-tab=lib]').count(), 0);
      await settings.getByRole('button', { name: 'Về giao diện mặc định' }).click();
      assert.equal(await css('--brand'), '#1b34c9');
      assert.equal(await rail.locator('[data-tab=lib]').count(), 1);

      // A key saved in Settings reaches the other tabs without a reload and is never sent back.
      const ai = page.getByRole('region', { name: 'Kết nối AI' }),
        card = ai.locator('#provider-card-openai');
      await card.locator('summary').click();
      const enabled = card.getByLabel('Cho phép dùng');
      if (!(await enabled.isChecked())) await enabled.check();
      await card.getByLabel('API key').fill('shell-fixture-key');
      await card.getByLabel('Model').fill('fixture-model');
      await ai.getByRole('button', { name: 'Lưu kết nối' }).click();
      await ai.getByRole('status').filter({ hasText: 'Đã lưu' }).waitFor();
      assert.equal(await card.getByLabel('API key').inputValue(), '');
      assert.doesNotMatch(await (await page.request.get(base + '/api/ai/state')).text(), /shell-fixture-key/);
      await goTab(page, 'audit');
      await page.getByLabel('Provider thao tác').selectOption('openai');
      await advanced(page);
      assert.equal(await page.getByLabel('Model thao tác').inputValue(), 'fixture-model');

      // Compare: the picker is one block split in half, the diff takes the rest of the window, and each side copies and expands alone.
      const left = Array.from({ length: 90 }, (_, i) => `- Dòng ${i}: ${'chữ '.repeat((i % 7) * 9)}`).join('\n') + '\n',
        right = left.replace('Dòng 3:', 'Dòng ba:').replace('- Dòng 60:', '- Thêm mới\n- Dòng 60:');
      fs.writeFileSync(path.join(root, 'left.md'), left);
      fs.writeFileSync(path.join(root, 'right.md'), right.replace(/\n/g, '\r\n'));
      await goTab(page, 'diff');
      await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
      await page.getByLabel('Chọn so sánh left.md').check();
      await page.getByLabel('Chọn so sánh right.md').check();
      await page.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
      await page.getByTestId('physical-diff').waitFor();
      const box = (selector: string) =>
        page.locator(selector).evaluate(el => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        });
      const near = (a: number, b: number, what: string, slack = 2) =>
        assert.ok(Math.abs(a - b) <= slack, `${what}: ${a} vs ${b}`);
      const filesBox = await box('.comparison-sources'),
        sideA = await box('.side[data-side=A]'),
        sideB = await box('.side[data-side=B]'),
        result = await box('.result');
      near(sideA.width, sideB.width, 'equal sides');
      near(sideA.top, sideB.top, 'same top');
      near(result.left, sideA.left, 'diff starts at source A inside its node');
      near(result.right, sideB.right, 'diff ends at side B');
      assert.ok(filesBox.width > 0);
      assert.ok((await box('#rail')).width <= 60, 'the permanent rail stays compact');
      assert.equal(await page.locator('.desk-drawer').count(), 0, 'the drawer gives its space back to the canvas');
      for (const [name, text] of [
        ['A', left],
        ['B', right],
      ]) {
        await page.getByRole('button', { name: `Sao chép ${name}`, exact: true }).click();
        await page
          .getByRole('status')
          .filter({ hasText: `Đã sao chép ${name}.` })
          .waitFor();
        // The Windows clipboard stores line breaks as CRLF.
        assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n'), text);
      }
      const oldPane = page.getByTestId('diff-old-pane'),
        newPane = page.getByTestId('diff-new-pane');
      const topRow = (pane: typeof newPane) =>
        pane.evaluate(
          el =>
            ([...el.children] as HTMLElement[]).find(r => r.offsetTop + r.offsetHeight > el.scrollTop + 2)!.dataset.row,
        );
      await newPane.evaluate(el => {
        el.scrollTop = (el.children[40] as HTMLElement).offsetTop;
      });
      const lifted = page.locator(':popover-open'),
        covers = async () => {
          const b = await box(':popover-open');
          assert.ok(b.width > 1300 && b.height > 800, JSON.stringify(b));
        };
      await page.getByRole('button', { name: 'Phóng to B', exact: true }).click();
      await page.waitForTimeout(250);
      assert.equal(await oldPane.isVisible(), false);
      await covers();
      assert.equal(await topRow(newPane), '40');
      near(
        (await box('[data-testid=diff-new-pane]')).width,
        (await box(':popover-open')).width,
        'one side takes the full width',
        4,
      );
      await page.getByRole('button', { name: 'Thu nhỏ lại', exact: true }).click();
      assert.equal(await lifted.count(), 0);
      assert.equal(await topRow(newPane), '40');
      assert.equal(await topRow(oldPane), '40', 'the hidden side comes back at the same row');
      // Esc and a click outside close it. The click does nothing else, even on top of a tab, and the reading position stays.
      for (const shut of [() => page.keyboard.press('Escape'), () => page.mouse.click(14, 285)]) {
        await page.getByRole('button', { name: 'Phóng to cả hai khung', exact: true }).click();
        await page.waitForTimeout(250);
        await covers();
        assert.equal((await oldPane.isVisible()) && (await newPane.isVisible()), true);
        await shut();
        await page.getByRole('button', { name: 'Phóng to cả hai khung', exact: true }).waitFor();
        assert.equal(await lifted.count(), 0);
        assert.equal(await page.getByTestId('diff-surface').isVisible(), true);
        assert.equal(await topRow(newPane), '40');
        near((await box('.result')).height, result.height, 'back in its place');
      }

      // Fresh windows at real desktop sizes: nothing is cut off sideways and the shell fills the window exactly.
      const check = async (width: number, height: number, tab: Page) => {
        await tab.goto(base);
        await goTab(tab, 'edit');
        await tab.getByRole('button', { name: /b.md markdown/ }).click();
        await tab.locator('.editor textarea').waitFor();
        await advanced(tab);
        for (const name of ['home', 'edit', 'diff', 'audit', 'log', 'ver', 'lib', 'set'] as Tab[]) {
          await goTab(tab, name);
          const size = await tab.evaluate(() => {
            const main = document.querySelector('main')!,
              box = main.getBoundingClientRect();
            return {
              main: main.scrollWidth - main.clientWidth,
              page: document.documentElement.scrollWidth - innerWidth,
              bottom: Math.abs(box.bottom - innerHeight) < 1.5,
              right: Math.abs(box.right - innerWidth) < 1.5,
              cut: [],
            };
          });
          assert.deepEqual(
            size,
            { main: 0, page: 0, bottom: true, right: true, cut: [] },
            `${width}x${height} ${name}`,
          );
        }
        await tab.context().close();
      };
      await Promise.all(
        [
          [960, 640],
          [1280, 720],
          [1366, 768],
          [1920, 1080],
          [2560, 1440],
          [3440, 1440],
          [3840, 2160],
        ].map(async ([width, height]) =>
          check(width, height, await (await browser.newContext({ viewport: { width, height } })).newPage()),
        ),
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(outside, []);
    } finally {
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
