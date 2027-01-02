import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, closeDrawer, connectInput, focusModule, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';

test(
  'Simple workbench restores the v0.5 workflow on shared drafts, revisions and comparisons without creating nodes',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-simple-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'AGENTS.md');
    fs.writeFileSync(file, '\uFEFF# Rules\r\nKeep data.\r\n');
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
      const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
      await context.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'simple', area: 'agents', tab: 'home' }));
        localStorage.setItem('pm-picker', '"open"');
        localStorage.setItem('pm-compare-view', '"full"');
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const response = await page.request.post(`${base}/api/local/workspaces`, { data: { rootPath: root } }),
        workspace = await response.json();
      assert.ok(response.ok());
      await page.goto(base);
      await page.locator('[data-workbench=simple]').waitFor();
      const tab = async (name: string) => {
        await page.locator(`#rail [data-tab=${name}]`).click();
      };
      await tab('edit');
      await page.getByRole('button', { name: /AGENTS.md markdown/ }).click();
      const editor = page.locator('textarea[data-document]');
      await editor.fill('# Rules\nKeep every draft.\n');
      const element = await editor.elementHandle();
      await tab('home');
      await tab('edit');
      assert.equal(await editor.inputValue(), '# Rules\nKeep every draft.\n');
      assert.equal(await editor.evaluate((node, original) => node === original, element), true);
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Đã lưu file và xác nhận revision.' }).waitFor();
      assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF# Rules\r\nKeep every draft.\r\n');
      await editor.fill('Bản nháp được giữ');
      fs.writeFileSync(file, 'External edit');
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'The file was changed outside the app' }).waitFor();
      assert.equal(await editor.inputValue(), 'Bản nháp được giữ');
      await tab('diff');
      await page.getByLabel('Pasted text A', { exact: true }).fill('Full source A');
      await page.getByLabel('Pasted text B', { exact: true }).fill('Full source B');
      await page.getByRole('button', { name: 'Compare A/B', exact: true }).click();
      await page.getByTestId('physical-diff').waitFor();
      assert.match(await page.getByTestId('physical-diff').innerText(), /Full source/);
      await tab('audit');
      await page
        .getByRole('heading', { name: /Audit|Check|Kiểm tra/ })
        .first()
        .waitFor();
      await tab('ver');
      await page.getByRole('button', { name: 'Save history of a file', exact: true }).click();
      await page.getByLabel('Old revision', { exact: true }).waitFor();
      assert.ok((await page.getByLabel('Old revision', { exact: true }).locator('option').count()) >= 2);
      await page.getByRole('button', { name: 'Read the old revision', exact: true }).click();
      await page.getByTestId('snapshot-content').waitFor();
      for (const name of ['log', 'lib', 'set', 'edit']) await tab(name);
      assert.equal(await editor.inputValue(), 'Bản nháp được giữ');
      assert.equal(await page.locator('.react-flow').count(), 0);
      const studio = await page.request.get(`${base}/api/local/workspaces/${workspace.id}/studio`).then(r => r.json());
      assert.equal(studio.canvas, null);
      await page.screenshot({ path: '.cache/simple-cp1.png' });
      page.once('dialog', d => d.accept());
      await page.reload();
      await page.getByLabel('Document text', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Document text', { exact: true }).inputValue(), 'Bản nháp được giữ');
      assert.equal(fs.readFileSync(file, 'utf8'), 'External edit');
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
  'workbench switching parks views, shares the document writer and transfers only explicitly chosen complete sources',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-workbench-switch-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'AGENTS.md');
    fs.writeFileSync(file, 'Original rules.');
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
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const workspace = await page.request
        .post(`${base}/api/local/workspaces`, { data: { rootPath: root } })
        .then(r => r.json());
      const docs = await page.request
          .post(`${base}/api/local/workspaces/${workspace.id}/scan`, { data: {} })
          .then(r => r.json()),
        doc = docs.documents[0];
      await page.goto(base);
      await page.locator('#pm[data-workbench=simple]').waitFor();
      const mode = async (name: string) => {
        await page
          .getByRole('group', { name: /^(Giao diện làm việc|Workbench)$/ })
          .getByRole('button', { name, exact: true })
          .click();
        await page.locator(`#pm[data-workbench=${name.toLowerCase()}]`).waitFor();
      };
      await page.locator('#rail [data-tab=edit]').click();
      // The chosen area has no file, so Other areas opens by itself.
      await page.getByText(/chưa có file\. Các file của thư mục này nằm ở Khu khác bên dưới\./).waitFor();
      await page.getByRole('button', { name: /AGENTS.md markdown/ }).click();
      const simpleText = page.locator('textarea[data-document]');
      await simpleText.fill('Shared unsaved rules.');
      const simpleElement = await simpleText.elementHandle();
      await simpleText.evaluate(el => {
        (window as any).simpleText = el;
        (el as HTMLTextAreaElement).setSelectionRange(2, 8);
      });
      let navigations = 0;
      page.on('framenavigated', () => navigations++);
      await mode('Advanced');
      assert.equal(
        await page.locator('.react-flow__node').count(),
        0,
        'switching alone never builds a graph from Simple',
      );
      const editor = await addModule(page, 'editor');
      await moduleView(page, editor).getByLabel('Tài liệu module', { exact: true }).selectOption(doc.id);
      const advancedText = moduleView(page, editor).locator('textarea[data-document]');
      await advancedText.waitFor();
      assert.equal(await advancedText.inputValue(), 'Shared unsaved rules.');
      const writes: string[] = [];
      page.on('request', r => {
        if (r.method() === 'PUT' && r.url().endsWith(`/documents/${doc.id}/draft`)) writes.push(r.url());
      });
      await advancedText.fill('Changed through Advanced.');
      const config = await addModule(page, 'config');
      const configName = moduleView(page, config).getByLabel('Tên cấu hình', { exact: true });
      await configName.fill('Unsaved configuration');
      const configElement = await configName.elementHandle();
      await page.mouse.move(1800, 1000);
      await page.mouse.down();
      await page.mouse.move(1740, 960, { steps: 8 });
      await page.mouse.up();
      await saveBoard(page);
      const snapshot = await page.request
          .get(`${base}/api/local/workspaces/${workspace.id}/studio`)
          .then(r => r.json()),
        before = await page.locator('.react-flow__viewport').getAttribute('style');
      await mode('Simple');
      assert.equal(await simpleText.evaluate((node, original) => node === original, simpleElement), true);
      assert.equal(await simpleText.inputValue(), 'Changed through Advanced.');
      assert.equal(await page.locator('#rail [aria-current=page]').getAttribute('data-tab'), 'edit');
      await simpleText.fill('Changed through Simple.');
      await mode('Advanced');
      assert.equal(await configName.evaluate((node, original) => node === original, configElement), true);
      assert.equal(await configName.inputValue(), 'Unsaved configuration');
      assert.equal(await advancedText.inputValue(), 'Changed through Simple.');
      assert.equal(await page.locator('.react-flow__viewport').getAttribute('style'), before);
      assert.equal(await page.locator('.react-flow__node').count(), 2);
      await mode('Simple');
      await page.getByRole('button', { name: 'Mở trong Advanced', exact: true }).click();
      await moduleView(page, editor).waitFor();
      assert.equal(
        await page.locator('.react-flow__node').count(),
        2,
        'the explicit document handoff reuses its existing unwired editor',
      );
      await mode('Simple');
      await page.locator('#rail [data-tab=diff]').click();
      await page.getByLabel('Văn bản dán A', { exact: true }).fill('Complete Simple A.');
      await page.getByLabel('Văn bản dán B', { exact: true }).fill('Complete Simple B.');
      await page.getByRole('button', { name: 'Mở cặp A/B trong Advanced', exact: true }).click();
      await moduleView(page, 'diff').waitFor();
      assert.equal(
        await moduleView(page, 'diff').getByLabel('Văn bản dán A', { exact: true }).inputValue(),
        'Complete Simple A.',
      );
      assert.equal(
        await moduleView(page, 'diff').getByLabel('Văn bản dán B', { exact: true }).inputValue(),
        'Complete Simple B.',
      );
      const source = await addModule(page, 'source');
      await moduleView(page, source).locator('textarea').fill('Independent full Advanced A.');
      await connectInput(page, 'diff', 'A', source);
      await mode('Simple');
      assert.equal(
        await page.getByLabel('Văn bản dán A', { exact: true }).inputValue(),
        'Complete Simple A.',
        'node edits do not overwrite Simple Compare',
      );
      await mode('Advanced');
      await focusModule(page, 'diff');
      page.once('dialog', d => d.accept());
      await moduleView(page, 'diff').getByRole('button', { name: 'Mở trong Simple', exact: true }).click();
      await page.locator('#pm[data-workbench=simple]').waitFor();
      assert.equal(
        await page.getByLabel('Văn bản dán A', { exact: true }).inputValue(),
        'Independent full Advanced A.',
      );
      assert.equal(await page.getByLabel('Văn bản dán B', { exact: true }).inputValue(), 'Complete Simple B.');
      assert.equal(navigations, 0);
      assert.equal(fs.readFileSync(file, 'utf8'), 'Original rules.');
      assert.ok(writes.length <= 2, `duplicate draft writers: ${writes.length}`);
      assert.deepEqual(
        snapshot.canvas.snapshot.nodes.map((n: any) => n.id),
        [editor, config],
      );
      assert.deepEqual(errors, []);
      await page.screenshot({ path: '.cache/workbench-switch-simple.png' });
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
