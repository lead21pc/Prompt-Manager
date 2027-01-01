import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, closeDrawer, connectInput, drawer, focusModule, moduleView, registerFolder } from './graph-helpers';

test(
  'text graph editors: one shared writer, independent document views, retained DOM, late saves and restart keep drafts and reject conflicts',
  { timeout: 150000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-editors-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const fileA = path.join(root, 'a.md'),
      fileB = path.join(root, 'b.md'),
      originalA = '\uFEFF# A\r\nKeep original.\r\n',
      originalB = '# B\nOther original.\n';
    fs.writeFileSync(fileA, originalA);
    fs.writeFileSync(fileB, originalB);
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { startServer, localWorkspaceApi } = await import('../server');
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`,
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    let release = () => {};
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(12000);
      page.on('dialog', d => d.accept());
      const errors: string[] = [],
        draftWrites: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', request => {
        if (request.method() === 'PUT' && request.url().endsWith('/draft')) draftWrites.push(request.url());
      });
      await page.goto(base);
      const w = await registerFolder(page, root);
      const scan = await page.request.post(`${base}/api/local/workspaces/${w}/scan`, { data: {} }).then(r => r.json()),
        a = scan.documents.find((d: any) => d.relativePath === 'a.md').id,
        b = scan.documents.find((d: any) => d.relativePath === 'b.md').id;
      const one = await addModule(page, 'editor'),
        v1 = moduleView(page, one);
      await v1.getByLabel('Tài liệu module', { exact: true }).selectOption(a);
      const text1 = v1.getByLabel('Nội dung tài liệu', { exact: true });
      await text1.waitFor();
      const draftA = '# A\nShared working text.\n' + Array.from({ length: 80 }, (_, i) => `Line ${i}`).join('\n');
      await text1.fill(draftA);
      const two = await addModule(page, 'editor'),
        v2 = moduleView(page, two);
      await v2.getByLabel('Tài liệu module', { exact: true }).selectOption(a);
      const text2 = v2.getByLabel('Nội dung tài liệu', { exact: true });
      await text2.waitFor();
      assert.equal(await text2.inputValue(), draftA);
      await page.waitForTimeout(1000);
      assert.equal(
        draftWrites.filter(url => url.includes(`/documents/${a}/`)).length,
        1,
        'two views must not create a second draft writer',
      );
      await focusModule(page, one);
      await text1.evaluate((el: HTMLTextAreaElement) => {
        (window as any).originalGraphEditor = el;
        el.setSelectionRange(12, 24);
        el.scrollTop = 90;
      });
      const position = await text1.evaluate((el: HTMLTextAreaElement) => [
        el.selectionStart,
        el.selectionEnd,
        el.scrollTop,
      ]);
      await v1.getByRole('button', { name: 'Gắn cạnh', exact: true }).click();
      await v1.getByRole('button', { name: 'Tách node', exact: true }).click();
      await v1.getByRole('button', { name: 'Đóng vùng Soạn', exact: true }).click();
      await focusModule(page, one);
      assert.equal(await text1.evaluate(el => el === (window as any).originalGraphEditor), true);
      assert.deepEqual(
        await text1.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd, el.scrollTop]),
        position,
      );
      await focusModule(page, two);
      await v2.getByLabel('Tài liệu module', { exact: true }).selectOption(b);
      await text2.waitFor();
      const draftB = '# B\nIndependent working draft.\n';
      await text2.fill(draftB);
      assert.equal(await text1.inputValue(), draftA);
      assert.equal(fs.readFileSync(fileA, 'utf8'), originalA);
      assert.equal(fs.readFileSync(fileB, 'utf8'), originalB);
      // Saving B can complete after this view switches to A; its callback cannot replace A's text.
      let started!: () => void;
      const pending = new Promise<void>(r => {
          started = r;
        }),
        gate = new Promise<void>(r => {
          release = r;
        });
      await page.route(`**/api/local/documents/${b}`, async route => {
        if (route.request().method() === 'PUT') {
          started();
          await gate;
        }
        await route.continue();
      });
      await v2.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await pending;
      await v2.getByLabel('Tài liệu module', { exact: true }).selectOption(a);
      await text2.waitFor();
      assert.equal(await text2.inputValue(), draftA);
      await focusModule(page, one);
      await text1.fill(draftA + '\nLatest A');
      release();
      await page.waitForFunction(async id => !(await (await fetch(`/api/local/documents/${id}/draft`)).json()), b);
      assert.equal(await text1.inputValue(), draftA + '\nLatest A');
      assert.equal(await text2.inputValue(), draftA + '\nLatest A');
      assert.equal(fs.readFileSync(fileB, 'utf8'), draftB);
      await page.unroute(`**/api/local/documents/${b}`);
      await v1.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await v1.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
      assert.equal(fs.readFileSync(fileA, 'utf8'), '\uFEFF' + (draftA + '\nLatest A').replace(/\n/g, '\r\n'));
      // Both views retain the same conflicted draft when the external file changes.
      fs.writeFileSync(fileA, 'Externally changed');
      await text1.fill('Keep this conflicted buffer');
      await v1.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await v1.getByRole('alert').filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
      assert.equal(await text2.inputValue(), 'Keep this conflicted buffer');
      assert.equal(fs.readFileSync(fileA, 'utf8'), 'Externally changed');
      await page.waitForFunction(
        async id =>
          (await (await fetch(`/api/local/documents/${id}/draft`)).json())?.content === 'Keep this conflicted buffer',
        a,
      );
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'),
      );
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await focusModule(page, one);
      assert.equal(await text1.inputValue(), 'Keep this conflicted buffer');
      await focusModule(page, two);
      assert.equal(await text2.inputValue(), 'Keep this conflicted buffer');
      assert.equal(fs.readFileSync(fileA, 'utf8'), 'Externally changed');
      assert.deepEqual(errors, []);
    } finally {
      release();
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
