import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { addModule, closeDrawer, connectInput, drawer, dragWire, focusModule, moduleView } from './graph-helpers';
import { language, saveBoard } from './ui-helpers';

const summary = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"] .node-source-summary`);
async function quick(page: Page, x: number, y: number) {
  await closeDrawer(page);
  await page.mouse.click(x, y);
  await page.keyboard.press('Space');
  const menu = page.getByRole('dialog', { name: 'Thêm tại con trỏ', exact: true });
  await menu.waitFor();
  return menu;
}
async function wireToEmpty(page: Page, source: string, port: string, x: number, y: number) {
  await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const h = (await page
    .locator(`.react-flow__node[data-id="${source}"] [data-direction=source][data-port="${port}"]`)
    .boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 14 });
  await page.mouse.up();
  const menu = page.getByRole('dialog', { name: /^(Tạo module đích|Create destination module)$/ });
  await menu.waitFor();
  return menu;
}

test(
  'first friction package: cursor add, typed destination creation and truthful source summaries preserve graph ownership and persistence',
  { timeout: 150000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-first-package-')),
      root = path.join(directory, 'files'),
      other = path.join(directory, 'other');
    fs.mkdirSync(root);
    fs.mkdirSync(other);
    const file = path.join(root, 'AGENTS.md'),
      original = '\uFEFF# Rules\r\nKeep every instruction.\r\n';
    fs.writeFileSync(file, original);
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
      const post = async (url: string, data: unknown) => {
        const response = await page.request.post(base + '/api/local' + url, { data });
        assert.ok(response.ok(), await response.text());
        return response.json();
      };
      const workspace = await post('/workspaces', { rootPath: root }),
        w2 = await post('/workspaces', { rootPath: other, activate: false }),
        doc = (await post(`/workspaces/${workspace.id}/scan`, {})).documents[0];
      const opened = await page.request.get(`${base}/api/local/documents/${doc.id}`).then(r => r.json()),
        revision = opened.revisions.at(-1).id;
      const board = () => page.request.get(`${base}/api/local/workspaces/${workspace.id}/studio`).then(r => r.json());
      await page.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'advanced' }));
      });
      await page.goto(base);
      await page.locator('#rail').waitFor();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      let menu = await quick(page, 220, 170);
      await menu.getByRole('combobox').fill('Nguồn');
      await page.keyboard.press('Enter');
      await moduleView(page, 'source').waitFor();
      const box = (await page.locator('.react-flow__node[data-id=source]').boundingBox())!;
      assert.ok(Math.abs(box.x - 220) < 3 && Math.abs(box.y - 170) < 3, JSON.stringify(box));
      const source = moduleView(page, 'source');
      await source.getByLabel(/^Nguồn canvas/).selectOption(doc.id);
      await summary(page, 'source')
        .getByText(/file đã lưu/)
        .waitFor();
      assert.match(await summary(page, 'source').innerText(), /AGENTS.md/);
      const count = await page.locator('.react-flow__node').count();
      menu = await quick(page, 1650, 220);
      await menu.getByRole('combobox').fill('not-a-module');
      await menu.getByRole('status').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.react-flow__node').count(), count);
      menu = await quick(page, 1890, 1000);
      const m = (await menu.boundingBox())!;
      assert.ok(m.x >= 0 && m.x + m.width <= 1920 && m.y + m.height <= 1080);
      await page.mouse.click(1550, 140);
      await menu.waitFor({ state: 'detached' });
      // The drop opens choices but does not mutate the graph until one exact input is chosen.
      menu = await wireToEmpty(page, 'source', 'source', 1080, 230);
      assert.equal(await page.locator('.react-flow__node').count(), count);
      assert.equal(await menu.getByRole('option', { name: /Diff A|Cấu hình chạy/ }).count(), 0);
      await menu.getByRole('combobox').fill('So sánh');
      assert.equal(await menu.getByRole('option').count(), 2);
      await menu.getByRole('option', { name: 'So sánh · B · đầy đủ', exact: true }).click();
      await moduleView(page, 'diff').waitFor();
      await saveBoard(page);
      let saved = (await board()).canvas.snapshot;
      assert.deepEqual(
        saved.edges.map((e: any) => [e.source, e.sourceHandle, e.target, e.targetHandle]),
        [['source', 'source', 'diff', 'B']],
      );
      const placed = saved.nodes.find((n: any) => n.id === 'diff'),
        origin = saved.nodes.find((n: any) => n.id === 'source');
      assert.ok(Math.abs((placed.position.x - origin.position.x) * 0.85 - (1080 - 220)) < 3);
      assert.match(
        await summary(page, 'diff').locator('[data-summary-port=B]').innerText(),
        /source.*AGENTS.md.*file đã lưu/,
      );
      // Cancelling a new wire and trying a mismatched existing input never replace the existing B edge.
      menu = await wireToEmpty(page, 'source', 'source', 1650, 600);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.react-flow__node').count(), count + 1);
      const delta = await addModule(page, 'delta-a');
      await dragWire(page, 'source', 'source', delta, 'result');
      assert.equal(await page.getByRole('dialog').count(), 0);
      await saveBoard(page);
      assert.equal((await board()).canvas.snapshot.edges.length, 1);
      await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
      await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      const reconnect = (await page.locator('.react-flow__edgeupdater-target').first().boundingBox())!;
      await page.mouse.move(reconnect.x + reconnect.width / 2, reconnect.y + reconnect.height / 2);
      await page.mouse.down();
      await page.mouse.move(1800, 920, { steps: 12 });
      await page.mouse.up();
      assert.equal(
        await page.getByRole('dialog').count(),
        0,
        'aborting an existing edge reconnection does not open a create menu',
      );
      await saveBoard(page);
      assert.equal((await board()).canvas.snapshot.edges[0].id, saved.edges[0].id);
      const editor = await addModule(page, 'editor');
      await moduleView(page, editor).getByLabel('Tài liệu module', { exact: true }).selectOption(doc.id);
      const text = moduleView(page, editor).locator('textarea[data-document]');
      await text.fill('Draft instructions');
      await page.keyboard.press('Space');
      assert.equal(await text.inputValue(), 'Draft instructions ');
      assert.equal(await page.getByRole('dialog').count(), 0, 'Space in the editor remains text input');
      await connectInput(page, 'diff', 'A', editor, 'saved');
      await connectInput(page, 'diff', 'B', editor, 'source');
      assert.match(await summary(page, 'diff').locator('[data-summary-port=A]').innerText(), /file đã lưu/);
      assert.match(await summary(page, 'diff').locator('[data-summary-port=B]').innerText(), /Bản đang soạn/);
      await text.fill('Draft changed again');
      assert.match(await summary(page, 'diff').locator('[data-summary-port=B]').innerText(), /Bản đang soạn/);
      assert.equal(fs.readFileSync(file, 'utf8'), original);
      await focusModule(page, 'source');
      await source.getByLabel(/^Revision canvas/).selectOption(revision);
      await connectInput(page, 'diff', 'A', 'source');
      assert.match(await summary(page, 'diff').locator('[data-summary-port=A]').innerText(), /revision đã ghim/);
      await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
      const incoming = (await page
        .locator('.react-flow__node[data-id=diff] [data-direction=target][data-port=A]')
        .boundingBox())!;
      await page.mouse.move(incoming.x + incoming.width / 2, incoming.y + incoming.height / 2);
      await page.mouse.down();
      await page.mouse.move(1780, 900, { steps: 10 });
      await page.mouse.up();
      assert.equal(await page.getByRole('dialog').count(), 0, 'dragging an input does not create a destination');
      await focusModule(page, 'source');
      await source.getByRole('button', { name: 'Đóng vùng Nguồn văn bản', exact: true }).click();
      assert.equal(await page.locator('.react-flow__node[data-id=source]').count(), 0);
      await summary(page, 'diff').locator('[data-summary-port=A]').click();
      await source.waitFor();
      assert.equal(await source.getByLabel(/^Revision canvas/).inputValue(), revision);
      // Configuration output is not presented as saved while its form is dirty.
      const config = await addModule(page, 'config');
      await moduleView(page, config).getByLabel('Tên cấu hình', { exact: true }).fill('Unsaved config');
      assert.match(await summary(page, config).innerText(), /chưa phát bản đã lưu/);
      const trial = await addModule(page, 'trial');
      await connectInput(page, trial, 'config', config, 'config');
      assert.match(
        await summary(page, trial).locator('[data-summary-port=config]').innerText(),
        /Chưa chọn cấu hình đã lưu/,
      );
      await saveBoard(page);
      saved = (await board()).canvas.snapshot;
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.locator('#rail').waitFor();
      assert.equal(await page.getByRole('dialog').count(), 0);
      assert.deepEqual((await board()).canvas.snapshot.edges, saved.edges);
      await summary(page, 'diff')
        .locator('[data-summary-port=A]')
        .getByText(/revision đã ghim/)
        .waitFor();
      await summary(page, 'diff')
        .locator('[data-summary-port=B]')
        .getByText(/Bản đang soạn/)
        .waitFor();
      await language(page, 'en');
      await focusModule(page, 'diff');
      assert.match(await summary(page, 'diff').innerText(), /pinned revision/);
      assert.match(await summary(page, 'diff').innerText(), /Live draft/);
      await page.getByRole('button', { name: 'Fit canvas', exact: true }).click();
      await page.screenshot({ path: '.cache/first-package-board.png' });
      // A menu is transient and cannot create a node in a workspace selected after it opened.
      await language(page, 'vi');
      await page.mouse.click(1820, 1000);
      await page.keyboard.press('Space');
      await page.getByRole('dialog').waitFor();
      const files = await drawer(page, 'files');
      await files.getByLabel('Workspace đã đăng ký', { exact: true }).selectOption(w2.id);
      await page.waitForFunction(
        path => document.querySelector('.studio-toolbar > small')?.textContent?.includes(path),
        w2.rootPath,
      );
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      assert.equal(await page.getByRole('dialog').count(), 0);
      assert.equal(await page.locator('.react-flow__node').count(), 0);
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
  'first friction package navigation: pointer position follows pan/zoom, English A/B stay distinct and templates use the existing graph builder',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-first-navigation-'));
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
      for (const scale of [0.9, 1.5]) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        await context.addInitScript(scale => {
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'advanced', lang: 'en', scale }));
        }, scale);
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        await page.goto(base);
        await page.locator('#rail').waitFor();
        await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
        await page.mouse.click(210, 210);
        await page.keyboard.press('Space');
        let menu = page.getByRole('dialog');
        await menu.getByRole('combobox').fill('Text source');
        await page.keyboard.press('Enter');
        await moduleView(page, 'source').getByRole('textbox').fill('Complete input');
        await page.mouse.move(1250, 800);
        await page.mouse.down();
        await page.mouse.move(1160, 760, { steps: 8 });
        await page.mouse.up();
        const viewport = page.locator('.react-flow__viewport'),
          oldTransform = await viewport.getAttribute('style');
        await page.locator('.react-flow__controls-zoomout').click();
        await page.waitForFunction(
          old => document.querySelector('.react-flow__viewport')?.getAttribute('style') !== old,
          oldTransform,
        );
        await page.mouse.click(850, 240);
        await page.keyboard.press('Space');
        menu = page.getByRole('dialog');
        await menu.getByRole('combobox').fill('Write');
        await menu.getByRole('option', { name: 'Write', exact: true }).click();
        assert.equal(
          await page.evaluate(() => JSON.parse(localStorage.getItem('pm-settings')!).tab),
          'edit',
          'quick creation activates the same tool context as the tray',
        );
        const box = (await page.locator('.react-flow__node[data-id=editor]').boundingBox())!;
        assert.ok(Math.abs(box.x - 850) < 3 && Math.abs(box.y - 240) < 3, JSON.stringify({ scale, box }));
        const textarea = moduleView(page, 'editor').getByLabel('Module text', { exact: true });
        await textarea.fill('Text');
        await page.keyboard.press('Space');
        assert.equal(await textarea.inputValue(), 'Text ');
        assert.equal(await page.getByRole('dialog').count(), 0);
        await page.getByRole('button', { name: 'Fit canvas', exact: true }).click();
        const empty = await page.evaluate(() => {
          const box = document.querySelector('.studio-flow')!.getBoundingClientRect();
          for (const y of [box.bottom - 50, box.top + 30])
            for (const x of [box.right - 40, box.left + 40]) {
              const el = document.elementFromPoint(x, y);
              if (el?.closest('.react-flow__pane') && !el.closest('.react-flow__node')) return { x, y };
            }
          throw new Error('No empty canvas point');
        });
        menu = await wireToEmpty(page, 'source', 'source', empty.x, empty.y);
        await menu.getByRole('combobox').fill('Compare');
        assert.deepEqual(await menu.getByRole('option').allTextContents(), [
          'Compare · A · complete',
          'Compare · B · complete',
        ]);
        await menu.getByRole('combobox').fill('Versions');
        assert.equal(await menu.getByRole('option').count(), 0, 'a pasted-text output cannot supply version history');
        await page.keyboard.press('Escape');
        await page.mouse.click(1320, 820);
        await page.keyboard.press('Space');
        menu = page.getByRole('dialog');
        await menu.getByRole('combobox').fill('Template');
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowUp');
        await menu.getByRole('option', { name: 'Template · Write text', exact: true }).click();
        assert.equal(await page.getByTestId('editor-surface').count(), 2);
        await context.close();
      }
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);

test(
  'canvas impact zones: selecting, dragging and resizing settle only the active node and retain the saved positions',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-impact-ui-')),
      root = path.join(directory, 'files');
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
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(10000);
      const w = await page.request
        .post(base + '/api/local/workspaces', { data: { rootPath: root } })
        .then(r => r.json());
      const node = (id: string, x: number, y: number, visible = true, placement = 'floating') => ({
        id,
        role: 'source',
        position: { x, y },
        width: 480,
        height: 300,
        visible,
        placement,
        params: { source: { documentId: '', revisionId: '', text: id } },
      });
      const original = {
        version: 2,
        nodes: [
          node('a', 80, 80),
          node('b', 180, 180),
          node('hidden', 80, 80, false),
          node('dock', 80, 80, true, 'docked'),
        ],
        edges: [],
        viewport: { x: 30, y: 20, zoom: 0.7 },
      };
      const written = await page.request.put(`${base}/api/local/workspaces/${w.id}/studio/canvas`, {
        data: { expectedRevision: 0, snapshot: original },
      });
      assert.ok(written.ok(), await written.text());
      const board = () =>
        page.request
          .get(`${base}/api/local/workspaces/${w.id}/studio`)
          .then(r => r.json())
          .then(v => v.canvas.snapshot);
      await page.goto(base);
      await page.waitForFunction(
        () =>
          !!document.querySelector('.react-flow__node[data-id=a]') && !document.querySelector('.studio-work[inert]'),
      );
      assert.deepEqual(
        (await board()).nodes.map((n: any) => n.position),
        original.nodes.map(n => n.position),
        'restoring a board does not rewrite its layout',
      );
      const a = page.locator('.react-flow__node[data-id=a]'),
        b = page.locator('.react-flow__node[data-id=b]');
      const clear = () =>
        page.waitForFunction(() => {
          const a = document.querySelector('.react-flow__node[data-id=a]')!.getBoundingClientRect(),
            b = document.querySelector('.react-flow__node[data-id=b]')!.getBoundingClientRect();
          return a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
        });
      let grip = (await a.locator('.studio-grip').boundingBox())!;
      await page.mouse.click(grip.x + 12, grip.y + 12);
      await clear();
      await saveBoard(page);
      let saved = await board();
      assert.notDeepEqual(saved.nodes.find((n: any) => n.id === 'a').position, original.nodes[0].position);
      assert.deepEqual(saved.nodes.find((n: any) => n.id === 'b').position, original.nodes[1].position);
      for (const id of ['hidden', 'dock'])
        assert.deepEqual(
          saved.nodes.find((n: any) => n.id === id).position,
          original.nodes.find(n => n.id === id)!.position,
        );
      await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
      grip = (await a.locator('.studio-grip').boundingBox())!;
      const target = (await b.boundingBox())!;
      await page.mouse.move(grip.x + 20, grip.y + 12);
      await page.mouse.down();
      await page.mouse.move(target.x + 40, target.y + 30, { steps: 14 });
      await page.mouse.up();
      await clear();
      await saveBoard(page);
      saved = await board();
      const aPosition = saved.nodes.find((n: any) => n.id === 'a').position;
      await b.locator('.studio-grip').click({ position: { x: 15, y: 12 } });
      const handle = (await b.locator('.react-flow__resize-control.handle.bottom.right').boundingBox())!;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(handle.x + handle.width / 2 + 180, handle.y + handle.height / 2 + 60, { steps: 12 });
      await page.mouse.up();
      await clear();
      await saveBoard(page);
      saved = await board();
      assert.deepEqual(saved.nodes.find((n: any) => n.id === 'a').position, aPosition);
      await page.reload();
      await page.waitForFunction(
        () =>
          !!document.querySelector('.react-flow__node[data-id=a]') && !document.querySelector('.studio-work[inert]'),
      );
      assert.deepEqual(
        (await board()).nodes.map((n: any) => [n.id, n.position]),
        saved.nodes.map((n: any) => [n.id, n.position]),
      );
      await clear();
      await page.screenshot({ path: '.cache/first-package-impact.png' });
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);

test(
  'canvas resize: a module made larger keeps its new size and steps clear of the module beside it',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-resize-ui-')),
      root = path.join(directory, 'files');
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
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(10000);
      const w = await page.request
        .post(base + '/api/local/workspaces', { data: { rootPath: root } })
        .then(r => r.json());
      const node = (id: string, x: number) => ({
        id,
        role: 'source',
        position: { x, y: 80 },
        width: 480,
        height: 300,
        visible: true,
        placement: 'floating',
        params: { source: { documentId: '', revisionId: '', text: id } },
      });
      // b sits to the left of a with only the impact gap between them, so growing b to the right runs into a.
      const original = {
        version: 2,
        nodes: [node('b', 80), node('a', 80 + 480 + 24)],
        edges: [],
        viewport: { x: 30, y: 20, zoom: 0.7 },
      };
      const written = await page.request.put(`${base}/api/local/workspaces/${w.id}/studio/canvas`, {
        data: { expectedRevision: 0, snapshot: original },
      });
      assert.ok(written.ok(), await written.text());
      const board = () =>
        page.request
          .get(`${base}/api/local/workspaces/${w.id}/studio`)
          .then(r => r.json())
          .then(v => v.canvas.snapshot);
      const ready = () =>
        page.waitForFunction(
          () =>
            !!document.querySelector('.react-flow__node[data-id=a]') && !document.querySelector('.studio-work[inert]'),
        );
      const rectangles = () =>
        page.evaluate(() =>
          ['a', 'b'].map(id =>
            document.querySelector(`.react-flow__node[data-id=${id}]`)!.getBoundingClientRect().toJSON(),
          ),
        );
      await page.goto(base);
      await ready();
      const b = page.locator('.react-flow__node[data-id=b]');
      await b.locator('.studio-grip').click({ position: { x: 15, y: 12 } });
      const handle = (await b.locator('.react-flow__resize-control.handle.bottom.right').boundingBox())!;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(handle.x + handle.width / 2 + 180, handle.y + handle.height / 2 + 60, { steps: 12 });
      await page.mouse.up();
      await page.waitForFunction(() => {
        const a = document.querySelector('.react-flow__node[data-id=a]')!.getBoundingClientRect(),
          b = document.querySelector('.react-flow__node[data-id=b]')!.getBoundingClientRect();
        return a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
      });
      await saveBoard(page);
      const saved = await board(),
        savedB = saved.nodes.find((n: any) => n.id === 'b');
      assert.deepEqual(
        saved.nodes.find((n: any) => n.id === 'a').position,
        original.nodes[1].position,
        'the other module stays put',
      );
      assert.ok(savedB.width > 480 && savedB.height > 300, `the new size is saved: ${savedB.width}x${savedB.height}`);
      const [, before] = await rectangles();
      await page.reload();
      await ready();
      const [, after] = await rectangles();
      assert.ok(
        Math.abs(after.width / after.height - before.width / before.height) < 0.01,
        'the reopened board shows the saved size',
      );
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
