import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { newGraphNode } from '../src/graph';
import { addModule, closeDrawer, drawer, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';

async function fixture(
  run: (f: { page: Page; base: string; directory: string; a: any; b: any }) => Promise<void>,
  empty = false,
) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-board-audit-'));
  for (const name of ['a', 'b']) {
    fs.mkdirSync(path.join(directory, name));
    fs.writeFileSync(path.join(directory, name, 'file.md'), `Original ${name}.`);
  }
  Object.assign(process.env, {
    PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
    PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
    PROMPT_MANAGER_NO_LISTEN: '1',
    NODE_ENV: 'production',
    GEMINI_API_KEY: '',
  });
  const { startServer, localWorkspaceApi } = await import('../server'),
    server = await startServer({ port: 0, source: path.resolve('.') }),
    base = `http://127.0.0.1:${(server.address() as any).port}`,
    browser = await chromium.launch({ headless: true, channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    page.setDefaultTimeout(10000);
    await page.addInitScript(() =>
      localStorage.setItem(
        'pm-settings',
        JSON.stringify({ workbench: 'simple', simpleTab: 'edit', advancedTab: 'edit', area: 'prompt' }),
      ),
    );
    const register = async (name: string) => {
      const w = await page.request
        .post(`${base}/api/local/workspaces`, {
          data: { rootPath: path.join(directory, name), activate: name === 'a' },
        })
        .then(r => r.json());
      await page.request.post(`${base}/api/local/workspaces/${w.id}/scan`, { data: { activate: false } });
      const snapshot = {
        version: 2,
        nodes: [
          newGraphNode(
            'source',
            `source-${name}`,
            { x: 60, y: 60 },
            { source: { documentId: '', revisionId: '', text: `Board ${name}.` } },
          ),
        ],
        edges: [],
        viewport: { x: 20, y: 20, zoom: 0.85 },
      };
      assert.ok(
        (
          await page.request.put(`${base}/api/local/workspaces/${w.id}/studio/canvas`, {
            data: { expectedRevision: 0, snapshot },
          })
        ).ok(),
      );
      return w;
    };
    const a = empty ? null : await register('a'),
      b = empty ? null : await register('b');
    await run({ page, base, directory, a, b });
  } finally {
    await browser.close();
    await new Promise<void>(r => server.close(() => r()));
    localWorkspaceApi.close();
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}
async function mode(page: Page, name: 'Simple' | 'Advanced') {
  await page
    .getByRole('group', { name: /^(Giao diện làm việc|Workbench)$/ })
    .getByRole('button', { name, exact: true })
    .click();
  await page.locator(`#pm[data-workbench=${name.toLowerCase()}]`).waitFor();
}
function gate() {
  let release!: () => void, started!: () => void;
  const held = new Promise<void>(r => (release = r)),
    pending = new Promise<void>(r => (started = r));
  return { held, pending, release, started };
}

test(
  'a canvas response arriving on another board remains restorable and cannot overwrite either saved board',
  { timeout: 60000 },
  async () =>
    fixture(async ({ page, base, a, b }) => {
      const waiting = gate(),
        url = `**/api/local/workspaces/${a.id}/studio`;
      await page.route(url, async route => {
        waiting.started();
        await waiting.held;
        await route.continue();
      });
      try {
        await page.goto(base);
        await waiting.pending;
        await page.locator('select[aria-label="Workspace đã đăng ký"]:visible').first().selectOption(b.id);
        await mode(page, 'Advanced');
        await moduleView(page, 'source-b').locator('textarea').waitFor();
        const response = page.waitForResponse(r => r.url().endsWith(`/workspaces/${a.id}/studio`));
        waiting.release();
        await response;
        await page.unroute(url);
        await drawer(page, 'files');
        await page.locator('select[aria-label="Workspace đã đăng ký"]:visible').first().selectOption(a.id);
        await moduleView(page, 'source-a').locator('textarea').waitFor();
        assert.equal(await moduleView(page, 'source-a').locator('textarea').inputValue(), 'Board a.');
        await saveBoard(page);
        const saved = await page.request.get(`${base}/api/local/workspaces/${a.id}/studio`).then(r => r.json());
        assert.equal(saved.canvas.snapshot.nodes[0].id, 'source-a');
        assert.equal(
          (await page.request.get(`${base}/api/local/workspaces/${b.id}/studio`).then(r => r.json())).canvas.snapshot
            .nodes[0].id,
          'source-b',
        );
      } finally {
        waiting.release();
        await page.unroute(url);
      }
    }),
);

test(
  'both workbenches create named blank boards without choosing existing folders and preserve previous files, drafts and canvas',
  { timeout: 90000 },
  async () =>
    fixture(async ({ page, base, a }) => {
      await page.goto(base);
      await page.getByRole('button', { name: /file.md markdown/ }).click();
      await page.locator('textarea[data-document]').fill('Original board draft.');
      await page.getByRole('button', { name: 'Tạo board mới', exact: true }).click();
      let dialog = page.getByRole('dialog');
      await dialog.getByLabel('Tên board', { exact: true }).fill('Cancel this');
      await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
      assert.equal((await page.request.get(`${base}/api/local/workspaces`).then(r => r.json())).workspaces.length, 2);
      await page.getByRole('button', { name: 'Tạo board mới', exact: true }).click();
      await dialog.getByLabel('Tên board', { exact: true }).fill('../invalid');
      await dialog.getByRole('button', { name: 'Tạo và mở', exact: true }).click();
      await dialog.getByRole('alert').filter({ hasText: 'Tên board không hợp lệ.' }).waitFor();
      assert.equal(
        (await page.request.get(`${base}/api/local/workspaces`).then(r => r.json())).activeWorkspaceId,
        a.id,
      );
      await dialog.getByLabel('Tên board', { exact: true }).fill('Simple board');
      let created = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/local/boards'));
      await dialog.getByRole('button', { name: 'Tạo và mở', exact: true }).click();
      const simple = await (await created).json();
      await dialog.waitFor({ state: 'detached' });
      assert.equal(await page.locator('#pm').getAttribute('data-workbench'), 'simple');
      await page.locator('input[aria-label="Tên file mới"]:visible').first().fill('prompt.md');
      await page.getByRole('button', { name: 'Tạo file', exact: true }).click();
      await page.locator('textarea[data-document]').fill('Keep the new Simple draft.');
      await mode(page, 'Advanced');
      assert.equal(await page.locator('[data-node-instance]').count(), 0);
      const source = await addModule(page, 'source');
      await moduleView(page, source).locator('textarea').fill('Saved canvas from Simple board.');
      await saveBoard(page);
      await page.getByRole('button', { name: 'English', exact: true }).click();
      await page.getByRole('button', { name: 'Create new board', exact: true }).click();
      dialog = page.getByRole('dialog');
      await dialog.getByLabel('Board name', { exact: true }).fill('Advanced board');
      created = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/api/local/boards'));
      await dialog.getByRole('button', { name: 'Create and open', exact: true }).click();
      const advanced = await (await created).json();
      await dialog.waitFor({ state: 'detached' });
      await page.waitForFunction(() => document.querySelector('.studio-status')?.textContent?.includes('0 module'));
      assert.equal(await page.locator('#pm').getAttribute('data-workbench'), 'advanced');
      assert.notEqual(simple.id, advanced.id);
      const getStudio = (id: string) =>
        page.request.get(`${base}/api/local/workspaces/${id}/studio`).then(r => r.json());
      assert.equal((await getStudio(advanced.id)).canvas.snapshot.nodes.length, 0);
      assert.equal(
        (await getStudio(simple.id)).canvas.snapshot.nodes[0].params.source.text,
        'Saved canvas from Simple board.',
      );
      assert.equal((await getStudio(a.id)).canvas.snapshot.nodes[0].id, 'source-a');
      await drawer(page, 'files');
      await page.locator('select[aria-label="Registered folder"]:visible').first().selectOption(simple.id);
      await closeDrawer(page);
      await moduleView(page, source).locator('textarea').waitFor();
      assert.equal(await moduleView(page, source).locator('textarea').inputValue(), 'Saved canvas from Simple board.');
      await mode(page, 'Simple');
      await page.getByRole('button', { name: /prompt.md markdown/ }).click();
      assert.equal(await page.locator('textarea[data-document]').inputValue(), 'Keep the new Simple draft.');
      assert.equal(fs.readFileSync(path.join(simple.rootPath, 'prompt.md'), 'utf8'), '');
      await page.getByRole('button', { name: 'Create new board', exact: true }).click();
      await dialog.getByLabel('Board name', { exact: true }).fill('Failed creation');
      await page.route('**/api/local/boards', route =>
        route.fulfill({ status: 500, json: { error: 'Fixture storage failure.' } }),
      );
      await dialog.getByRole('button', { name: 'Create and open', exact: true }).click();
      await dialog.getByRole('alert').filter({ hasText: 'Fixture storage failure.' }).waitFor();
      await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      assert.equal(await page.locator('textarea[data-document]').inputValue(), 'Keep the new Simple draft.');
    }),
);

test(
  'creating the first board adopts and persists the anonymous canvas instead of discarding its full sources',
  { timeout: 60000 },
  async () =>
    fixture(async ({ page, base }) => {
      await page.goto(base);
      await page.getByRole('button', { name: 'Tạo board mới', exact: true }).waitFor();
      const source = await addModule(page, 'source');
      await moduleView(page, source).locator('textarea').fill('Complete anonymous source.');
      await page.getByRole('button', { name: 'Tạo board mới', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('Canvas đang soạn sẽ được giữ và lưu vào board mới.').waitFor();
      await dialog.getByLabel('Tên board', { exact: true }).fill('First board');
      await dialog.getByRole('button', { name: 'Tạo và mở', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      const state = await page.request.get(`${base}/api/local/workspaces`).then(r => r.json()),
        stored = await page.request
          .get(`${base}/api/local/workspaces/${state.activeWorkspaceId}/studio`)
          .then(r => r.json());
      assert.equal(stored.canvas.snapshot.nodes[0].params.source.text, 'Complete anonymous source.');
      await page.reload();
      await mode(page, 'Advanced');
      await moduleView(page, source).locator('textarea').waitFor();
      assert.equal(await moduleView(page, source).locator('textarea').inputValue(), 'Complete anonymous source.');
    }, true),
);

test(
  'a failed board preflight keeps the active board and its open unsaved Simple document',
  { timeout: 60000 },
  async () =>
    fixture(async ({ page, base, a, b }) => {
      await page.goto(base);
      await page.getByRole('button', { name: /file.md markdown/ }).click();
      const text = page.locator('textarea[data-document]');
      await text.fill('Keep my draft.');
      await page.route(`**/api/local/workspaces/${b.id}/drafts`, route =>
        route.fulfill({ status: 500, json: { error: 'Fixture cannot read drafts.' } }),
      );
      await page.locator('select[aria-label="Workspace đã đăng ký"]:visible').first().selectOption(b.id);
      await page.getByRole('alert').filter({ hasText: 'Fixture cannot read drafts.' }).waitFor();
      assert.equal(await page.locator('select[aria-label="Workspace đã đăng ký"]:visible').first().inputValue(), a.id);
      assert.equal(await text.inputValue(), 'Keep my draft.');
      assert.equal(
        (await page.request.get(`${base}/api/local/workspaces`).then(r => r.json())).activeWorkspaceId,
        a.id,
      );
    }),
);

test(
  'leaving a cached board while its document references restore cannot cache the previous board as its own graph',
  { timeout: 60000 },
  async () =>
    fixture(async ({ page, base, a, b }) => {
      const scan = await page.request
          .post(`${base}/api/local/workspaces/${a.id}/scan`, { data: { activate: false } })
          .then(r => r.json()),
        doc = scan.documents[0];
      const snapshot = {
        version: 2,
        nodes: [
          newGraphNode(
            'source',
            'source-a',
            { x: 60, y: 60 },
            { source: { documentId: doc.id, revisionId: '', text: '' } },
          ),
        ],
        edges: [],
        viewport: { x: 20, y: 20, zoom: 0.85 },
      };
      assert.ok(
        (
          await page.request.put(`${base}/api/local/workspaces/${a.id}/studio/canvas`, {
            data: { expectedRevision: 1, snapshot },
          })
        ).ok(),
      );
      await page.goto(base);
      await mode(page, 'Advanced');
      await moduleView(page, 'source-a').waitFor();
      await drawer(page, 'files');
      const select = page.locator('select[aria-label="Workspace đã đăng ký"]:visible').first();
      await select.selectOption(b.id);
      await moduleView(page, 'source-b').locator('textarea').waitFor();
      const waiting = gate(),
        url = `**/api/local/documents/${doc.id}`;
      await page.route(url, async route => {
        waiting.started();
        await waiting.held;
        await route.continue();
      });
      try {
        await select.selectOption(a.id);
        await waiting.pending;
        await mode(page, 'Simple');
        await select.selectOption(b.id);
        await mode(page, 'Advanced');
        await moduleView(page, 'source-b').locator('textarea').waitFor();
        waiting.release();
        await page.unrouteAll({ behavior: 'wait' });
        await select.selectOption(a.id);
        await moduleView(page, 'source-a').waitFor();
        await saveBoard(page);
        const saved = await page.request.get(`${base}/api/local/workspaces/${a.id}/studio`).then(r => r.json());
        assert.equal(saved.canvas.snapshot.nodes[0].params.source.documentId, doc.id);
        assert.equal(saved.canvas.snapshot.nodes[0].id, 'source-a');
      } finally {
        waiting.release();
        await page.unrouteAll({ behavior: 'wait' });
      }
    }),
);
