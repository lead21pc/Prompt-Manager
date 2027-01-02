import { language } from './ui-helpers';
import { drawer, closeDrawer } from './graph-helpers';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { addFolder, goTab } from './ui-helpers';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-plugin-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

/** The panel redraws after file changes; use its actual keyboard action even when the canvas scales the iframe. */
async function trim(page: any, panel: any, answer: string) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const button = panel.getByRole('button', { name: 'Bỏ khoảng trắng cuối dòng trong bản nháp' });
    await button.focus();
    await button.press('Enter');
    if (
      await panel
        .getByText(answer)
        .waitFor({ timeout: 2000 })
        .then(
          () => true,
          () => false,
        )
    )
      return;
  }
  await panel
    .getByText(answer)
    .waitFor({ timeout: 1000 })
    .catch(async (error: Error) => {
      throw new Error(`${error.message}\nPanel: ${await panel.locator('body').innerText()}`);
    });
}

test(
  'plugin browser: the sample plugin starts off, shows its source, and works in each place only as far as each permission allows',
  { timeout: 150000 },
  async () => {
    const folder = path.join(directory, 'rules'),
      project = path.join(directory, 'project');
    fs.mkdirSync(folder);
    fs.mkdirSync(project);
    fs.writeFileSync(
      path.join(folder, 'core.md'),
      '# Scope\n- Ask first.   \n- TODO: say what is not tested.\n## Scope\n',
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
    // Stands for any host outside the app: it counts what reaches it, sockets included.
    const hits: string[] = [],
      outsideHost = http.createServer((req, res) => {
        hits.push(req.url || '');
        res.end('outside');
      });
    outsideHost.on('upgrade', (req, socket) => {
      hits.push(`socket ${req.url}`);
      socket.destroy();
    });
    await new Promise<void>(r => outsideHost.listen(0, '127.0.0.1', r));
    const away = `127.0.0.1:${(outsideHost.address() as any).port}`;
    // A plugin that tries every way out it can think of and writes down what happened, then tries to move its frame away.
    const hostile = path.join(directory, 'hostile');
    fs.mkdirSync(hostile);
    fs.writeFileSync(
      path.join(hostile, 'plugin.json'),
      JSON.stringify({
        id: 'fence-test',
        name: 'Thử rào',
        version: '1.0.0',
        entry: 'index.html',
        permissions: ['file.read'],
        contributes: { panel: { title: 'Thử rào' } },
      }),
    );
    fs.writeFileSync(
      path.join(hostile, 'index.html'),
      `<pre id="out">…</pre><script>
    const out = [], tryIt = async (name, work) => { try { await work(); out.push(name + ': reached'); } catch (e) { out.push(name + ': blocked'); } };
    (async () => {
      await tryIt('fetch', () => fetch('${base}/api/local/workspaces').then(r => r.text()));
      await tryIt('image', () => new Promise((ok, no) => { const i = new Image(); i.onload = ok; i.onerror = no; i.src = '${base}/api/health'; }));
      await tryIt('parent', () => parent.document.body.innerHTML);
      await tryIt('storage', () => localStorage.getItem('pm-settings'));
      await tryIt('cookie', () => document.cookie);
      await tryIt('popup', () => { if (!window.open('${base}')) throw new Error(); });
      await tryIt('file', () => pm.call('file.read'));
      await tryIt('outside', () => fetch('http://${away}/fetch'));
      try { new WebSocket('ws://${away}/socket'); } catch {}
      document.getElementById('out').textContent = out.join('\\n');
      setTimeout(() => { location.href = 'http://${away}/moved'; }, 1000);
    })();</script>`,
    );
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      context.setDefaultTimeout(10000);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await addFolder(page, folder);
      await goTab(page, 'set');
      const box = page.getByRole('region', { name: 'Plugin', exact: true }),
        card = box.getByRole('article', { name: 'Dàn ý và soát' });
      await box.getByRole('button', { name: 'Thêm plugin mẫu' }).click();
      await box.getByText('Plugin đang tắt: xem mã nguồn và quyền rồi mới bật.').waitFor();
      assert.equal(await card.getByRole('switch').isChecked(), false);
      for (const name of ['Đọc file đang mở', 'Sửa bản nháp', 'Lưu dữ liệu riêng'])
        assert.equal(await card.getByRole('checkbox', { name: new RegExp(name) }).isChecked(), false);
      await card.getByRole('button', { name: 'Xem mã nguồn' }).click();
      assert.match(await card.getByLabel('Mã nguồn plugin', { exact: true }).innerText(), /pm\.handle\('check'/);
      // Off, it shows nowhere and its page is not served.
      assert.equal(await page.locator('#rail [data-plugin=outline-check]').count(), 0);
      assert.equal((await page.request.get(base + '/api/local/plugins/outline-check/frame?point=panel')).status(), 403);

      // On, with nothing allowed: its tab and panel show, and each one says what it is missing.
      await card.getByRole('switch').click();
      await drawer(page, 'plug');
      await page.locator('.desk-drawer [data-plugin=outline-check]').waitFor();
      const served = await page.request.get(base + '/api/local/plugins/outline-check/frame?point=panel');
      assert.match(served.headers()['content-security-policy'], /^sandbox allow-scripts; default-src 'none'/);
      await goTab(page, 'edit');
      await page.getByRole('button', { name: /core\.md markdown/ }).click();
      const panel = page.frameLocator('iframe[title="Dàn ý của file · plugin"]');
      await panel.getByText('Plugin chưa được cho quyền: Đọc file đang mở.').waitFor();
      const preview = page.getByRole('region', { name: 'Xem trước theo nền tảng' });
      assert.equal(
        await preview.getByRole('option', { name: /Dàn ý · plugin/ }).count(),
        0,
        'a preview receives the file, so it waits for file.read',
      );

      // file.read: the panel reads the open file, Preview gains a platform and the plugin's checks.
      await goTab(page, 'set');
      await card.getByRole('checkbox', { name: /Đọc file đang mở/ }).click();
      await card.getByRole('checkbox', { name: /Đọc file đang mở/, checked: true }).waitFor();
      await goTab(page, 'edit');
      await panel.getByText(/2\s*tiêu đề/).waitFor();
      assert.match(await panel.locator('ol').innerText(), /Scope\s*dòng 1\s*Scope\s*dòng 4/);
      const checks = preview.getByTestId('preview-checks');
      await checks.locator('[data-source=plugin]').first().waitFor();
      assert.deepEqual(
        (await checks.locator('[data-source=plugin]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ')),
        [
          '! Soát nhanh: Dòng 3: Còn ghi chú chưa xong (TODO/FIXME).',
          '! Soát nhanh: Dòng 4: Tiêu đề “Scope” trùng với dòng 1.',
        ],
      );
      await preview.getByLabel('Nền tảng xem trước').selectOption('plugin:outline-check');
      await page
        .frameLocator('iframe[title="Dàn ý · plugin"]')
        .getByText(/2\s*tiêu đề/)
        .waitFor();
      // The text it shows follows the draft.
      const editor = page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true });
      await editor.fill('# Scope\n- Ask first.   \n## Tests\n### Unit\n');
      await page
        .frameLocator('iframe[title="Dàn ý · plugin"]')
        .getByText(/3\s*tiêu đề/)
        .waitFor();
      await panel.getByText('có thay đổi chưa lưu').waitFor();

      // draft.write: refused until allowed; then it changes the draft only.
      await trim(page, panel, 'Plugin chưa được cho quyền: Sửa bản nháp.');
      await goTab(page, 'set');
      await card.getByRole('checkbox', { name: /Sửa bản nháp/ }).click();
      await card.getByRole('checkbox', { name: /Sửa bản nháp/, checked: true }).waitFor();
      await goTab(page, 'edit');
      await trim(page, panel, 'Đã sửa bản nháp; file trên đĩa chưa đổi.');
      assert.equal(await editor.inputValue(), '# Scope\n- Ask first.\n## Tests\n### Unit\n');
      await page.getByText(/Plugin đã thay bản nháp lúc/).waitFor();
      assert.equal(
        fs.readFileSync(path.join(folder, 'core.md'), 'utf8'),
        '# Scope\n- Ask first.   \n- TODO: say what is not tested.\n## Scope\n',
      );
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByText('Đã lưu file và xác nhận revision.').waitFor();

      // Export: the plugin's format writes its own file at the path its manifest names.
      await page.getByRole('button', { name: 'Xuất…', exact: true }).click();
      const exporting = page.getByRole('region', { name: 'Xuất', exact: true });
      await exporting.getByLabel('Thư mục xuất').fill(project);
      await exporting.getByRole('checkbox', { name: /AGENTS\.md/ }).uncheck();
      await exporting.getByRole('checkbox', { name: /Dàn ý \(Markdown\)/ }).check();
      await exporting.getByRole('list', { name: 'Sẽ ghi' }).getByText('outline/core.md').waitFor();
      await exporting.getByRole('button', { name: 'Xuất 1 file' }).click();
      await exporting.getByText('Đã ghi 1 file vào').waitFor();
      assert.equal(
        fs.readFileSync(path.join(project, 'outline', 'core.md'), 'utf8'),
        '# Dàn ý: core\n\n- Scope (dòng 1)\n  - Tests (dòng 3)\n    - Unit (dòng 4)\n',
      );

      // Its tab keeps a setting only once storage is allowed.
      await drawer(page, 'plug');
      await page.locator('.desk-drawer [data-plugin=outline-check]').click();
      await page.getByRole('heading', { name: 'Dàn ý', exact: true }).waitFor();
      const tab = page.frameLocator('.plugin-tab iframe');
      await tab.getByLabel(/Báo dòng dài hơn/).fill('60');
      await tab.getByLabel(/Báo dòng dài hơn/).press('Enter');
      await tab.getByText('Plugin chưa được cho quyền: Lưu dữ liệu riêng.').waitFor();

      // A plugin that tries to get out reaches nothing, and gets nothing from the app it was not given.
      await goTab(page, 'set');
      await box.getByLabel('Thư mục plugin').fill(hostile);
      await box.getByRole('button', { name: 'Thêm plugin', exact: true }).click();
      const fence = box.getByRole('article', { name: 'Thử rào' });
      await fence.getByRole('switch').click();
      await fence.getByRole('switch', { checked: true }).waitFor();
      await goTab(page, 'edit');
      const out = page.frameLocator('iframe[title="Thử rào · plugin"]').locator('#out');
      await out.getByText(/file: /).waitFor();
      assert.equal(
        await out.innerText(),
        ['fetch', 'image', 'parent', 'storage', 'cookie', 'popup', 'file', 'outside']
          .map(n => `${n}: blocked`)
          .join('\n'),
      );
      await page.waitForTimeout(2000);
      assert.deepEqual(hits, [], 'nothing reached the outside host');
      assert.equal(context.pages().length, 1);

      // English, at once, inside the plugin too.
      await language(page, 'en');
      await page
        .frameLocator('iframe[title="Outline of the file · plugin"]')
        .getByText(/3\s*headings/)
        .waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      outsideHost.close();
      await new Promise<void>(r => server.close(() => r()));
    }
  },
);
