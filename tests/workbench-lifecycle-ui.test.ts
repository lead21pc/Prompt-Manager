import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';
import { addModule, connectInput, drawer, focusModule, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';
import { providerFixture } from './m2-workflow';

type Fixture = { page: Page; browser: Browser; base: string; root: string; workspace: any; docs: any[] };
async function fixture(run: (f: Fixture) => Promise<void>) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-workbench-life-')),
    root = path.join(directory, 'files');
  fs.mkdirSync(root);
  fs.writeFileSync(
    path.join(root, 'a.md'),
    Array.from({ length: 160 }, (_, i) => `Rule ${i}: keep this complete source.`).join('\n'),
  );
  fs.writeFileSync(path.join(root, 'b.md'), 'Second document.');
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
    const workspace = await page.request
        .post(`${base}/api/local/workspaces`, { data: { rootPath: root } })
        .then(r => r.json()),
      scan = await page.request
        .post(`${base}/api/local/workspaces/${workspace.id}/scan`, { data: {} })
        .then(r => r.json());
    await page.goto(base);
    await page.locator('#pm[data-workbench=simple]').waitFor();
    await run({ page, browser, base, root, workspace, docs: scan.documents });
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
  let release!: () => void;
  const held = new Promise<void>(r => (release = r));
  let started!: () => void;
  const pending = new Promise<void>(r => (started = r));
  return { held, release, started, pending };
}

test(
  'shared settings keep one AI configuration form and saved provider state across workbench changes',
  { timeout: 60000 },
  async () =>
    fixture(async ({ page, base }) => {
      await page.locator('#rail [data-tab=set]').click();
      let card = page.locator('#provider-card-openai');
      await card.locator('summary').click();
      await card.getByLabel('Cho phép dùng', { exact: true }).check();
      const model = card.getByLabel('Model', { exact: true });
      await model.fill('model-from-simple');
      await card.getByLabel('API key', { exact: true }).fill('fixture-shared-settings-key');
      const element = await model.elementHandle();
      await mode(page, 'Advanced');
      await drawer(page, 'set');
      card = page.locator('#provider-card-openai');
      assert.equal(
        await card.getByLabel('Model', { exact: true }).inputValue(),
        'model-from-simple',
        'the settings form belongs to the app, not a workbench copy',
      );
      assert.equal(
        await card.getByLabel('Model', { exact: true }).evaluate((node, original) => node === original, element),
        true,
      );
      await page
        .getByRole('region', { name: 'Kết nối AI', exact: true })
        .getByRole('button', { name: 'Lưu kết nối', exact: true })
        .click();
      await page.getByRole('status').filter({ hasText: 'Đã lưu kết nối.' }).waitFor();
      await mode(page, 'Simple');
      assert.equal(await model.inputValue(), 'model-from-simple');
      assert.equal(await card.getByLabel('API key', { exact: true }).inputValue(), '');
      const saved = await page.request.get(`${base}/api/ai/state`).then(r => r.json());
      assert.equal(saved.providers.openai.defaultModel, 'model-from-simple');
      assert.equal(saved.providers.openai.hasApiKey, true);
      assert.equal(JSON.stringify(saved).includes('fixture-shared-settings-key'), false);
    }),
);

test(
  'model calls retain their own results and complete input when the other workbench becomes active',
  { timeout: 90000 },
  async () =>
    fixture(async ({ page, base }) => {
      const provider = await providerFixture();
      let waiting = gate();
      try {
        const response = await page.request.post(`${base}/api/ai/state`, {
          data: {
            providers: {
              openai: {
                enabled: true,
                apiKey: 'fixture-only',
                baseUrl: provider.baseUrl,
                defaultModel: 'fixture-model',
              },
            },
          },
        });
        assert.ok(response.ok());
        await page.getByRole('checkbox', { name: 'Hiện chi tiết', exact: true }).check();
        await page.locator('#rail [data-tab=audit]').click();
        const simple = page.getByRole('region', { name: 'Thao tác LLM', exact: true });
        await simple.getByLabel('Provider thao tác').selectOption('openai');
        await simple.getByLabel('Dán prompt cần kiểm tra').fill('Complete Simple model input.');
        await simple.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
        await page.route('**/api/local/llm-operation', async route => {
          const current = waiting;
          current.started();
          await current.held;
          await route.continue();
        });
        await simple.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
        await waiting.pending;
        await mode(page, 'Advanced');
        const config = await addModule(page, 'config');
        await moduleView(page, config).getByLabel('Tên cấu hình', { exact: true }).fill('Do not replace this form');
        let done = page.waitForResponse(r => r.url().endsWith('/api/local/llm-operation'));
        waiting.release();
        await done;
        assert.equal(await page.getByTestId('operation-output').count(), 0);
        await mode(page, 'Simple');
        await simple.getByTestId('operation-output').filter({ hasText: 'Giải thích fixture' }).waitFor();
        await mode(page, 'Advanced');
        const id = await addModule(page, 'audit'),
          advanced = moduleView(page, id);
        await advanced.getByLabel('Provider thao tác').selectOption('openai');
        await advanced.getByLabel('Dán prompt cần kiểm tra').fill('Complete Advanced model input.');
        await advanced.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
        waiting = gate();
        await advanced.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
        await waiting.pending;
        await mode(page, 'Simple');
        await simple.getByTestId('operation-output').waitFor();
        done = page.waitForResponse(r => r.url().endsWith('/api/local/llm-operation'));
        waiting.release();
        await done;
        await mode(page, 'Advanced');
        await advanced.getByTestId('operation-output').filter({ hasText: 'Giải thích fixture' }).waitFor();
        assert.equal(provider.calls.length, 2);
        assert.match(JSON.stringify(provider.calls[0]), /Complete Simple model input\./);
        assert.match(JSON.stringify(provider.calls[1]), /Complete Advanced model input\./);
      } finally {
        waiting.release();
        await page.unroute('**/api/local/llm-operation');
        await provider.close();
      }
    }),
);

test(
  'workbench pending comparisons finish in their own session and stale responses remain invalid after switching',
  { timeout: 90000 },
  async () =>
    fixture(async ({ page }) => {
      const errors: string[] = [],
        sent: any[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.locator('#rail [data-tab=diff]').click();
      await page.getByLabel('Văn bản dán A', { exact: true }).fill('Simple complete A.');
      await page.getByLabel('Văn bản dán B', { exact: true }).fill('Simple complete B.');
      let waiting = gate();
      await page.route('**/api/local/diff', async route => {
        sent.push(route.request().postDataJSON());
        const current = waiting;
        current.started();
        await current.held;
        await route.continue();
      });
      try {
        await page.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
        await waiting.pending;
        await mode(page, 'Advanced');
        const config = await addModule(page, 'config');
        await moduleView(page, config)
          .getByLabel('Tên cấu hình', { exact: true })
          .fill('Form retained during Simple comparison');
        let response = page.waitForResponse(r => r.url().endsWith('/api/local/diff'));
        waiting.release();
        await response;
        assert.equal(await page.locator('#pm').getAttribute('data-workbench'), 'advanced');
        assert.equal(
          await moduleView(page, config).getByLabel('Tên cấu hình', { exact: true }).inputValue(),
          'Form retained during Simple comparison',
        );
        await mode(page, 'Simple');
        await page.getByTestId('overview').waitFor();
        assert.deepEqual(sent[0], {
          left: { kind: 'text', text: 'Simple complete A.' },
          right: { kind: 'text', text: 'Simple complete B.' },
        });
        await mode(page, 'Advanced');
        const a = await addModule(page, 'source');
        await moduleView(page, a).locator('textarea').fill('Advanced full A.');
        const b = await addModule(page, 'source');
        await moduleView(page, b).locator('textarea').fill('Advanced full B.');
        const diff = await addModule(page, 'diff');
        await connectInput(page, diff, 'A', a);
        await connectInput(page, diff, 'B', b);
        waiting = gate();
        await moduleView(page, diff).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
        await waiting.pending;
        await mode(page, 'Simple');
        await page.getByTestId('overview').waitFor();
        response = page.waitForResponse(r => r.url().endsWith('/api/local/diff'));
        waiting.release();
        await response;
        await mode(page, 'Advanced');
        await moduleView(page, diff).getByRole('status').filter({ hasText: 'Đã phân giải' }).waitFor();
        waiting = gate();
        await moduleView(page, diff).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
        await waiting.pending;
        await focusModule(page, a);
        await moduleView(page, a).locator('textarea').fill('Advanced A changed while pending.');
        await mode(page, 'Simple');
        response = page.waitForResponse(r => r.url().endsWith('/api/local/diff'));
        waiting.release();
        await response;
        await mode(page, 'Advanced');
        await focusModule(page, diff);
        assert.equal(await moduleView(page, diff).getByRole('status').filter({ hasText: 'Đã phân giải' }).count(), 0);
        await mode(page, 'Simple');
        await page.getByTestId('overview').waitFor();
        assert.equal(sent.length, 3);
        assert.deepEqual(errors, []);
      } finally {
        waiting.release();
        await page.unroute('**/api/local/diff');
      }
    }),
);

test(
  'a save conflict arriving after a workbench switch stays with Simple and preserves its draft and the Advanced form',
  { timeout: 60000 },
  async () =>
    fixture(async ({ page, docs, root }) => {
      const doc = docs.find(d => d.relativePath === 'a.md');
      await page.locator('#rail [data-tab=edit]').click();
      await page.getByRole('button', { name: /a.md markdown/ }).click();
      const text = page.locator('textarea[data-document]');
      await text.fill('Unsaved Simple draft.');
      const waiting = gate(),
        url = `**/api/local/documents/${doc.id}`;
      await page.route(url, async route => {
        if (route.request().method() !== 'PUT') return route.continue();
        waiting.started();
        await waiting.held;
        await route.continue();
      });
      try {
        await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
        await waiting.pending;
        await mode(page, 'Advanced');
        const config = await addModule(page, 'config');
        await moduleView(page, config).getByLabel('Tên cấu hình', { exact: true }).fill('Keep this form');
        fs.writeFileSync(path.join(root, 'a.md'), 'External bytes must survive.');
        const response = page.waitForResponse(
          r => r.request().method() === 'PUT' && r.url().endsWith(`/documents/${doc.id}`),
        );
        waiting.release();
        assert.equal((await response).status(), 409);
        assert.equal(
          await page.locator('#document-workspace > [role=alert]').count(),
          0,
          'a late Simple save error must not appear as an Advanced error',
        );
        assert.equal(
          await moduleView(page, config).getByLabel('Tên cấu hình', { exact: true }).inputValue(),
          'Keep this form',
        );
        await mode(page, 'Simple');
        await page.getByRole('alert').filter({ hasText: 'File đã thay đổi bên ngoài' }).waitFor();
        assert.equal(await text.inputValue(), 'Unsaved Simple draft.');
        await page.getByRole('button', { name: 'English', exact: true }).click();
        await page.getByRole('alert').filter({ hasText: 'The file was changed outside the app' }).waitFor();
        assert.equal(fs.readFileSync(path.join(root, 'a.md'), 'utf8'), 'External bytes must survive.');
      } finally {
        waiting.release();
        await page.unroute(url);
      }
    }),
);

test(
  'workbench startup choices, retained scroll, pinned revisions and fresh-profile board detection preserve complete sources',
  { timeout: 90000 },
  async () =>
    fixture(async ({ page, browser, base, docs, workspace }) => {
      const doc = docs.find(d => d.relativePath === 'a.md');
      await page.locator('#rail [data-tab=edit]').click();
      await page.getByRole('button', { name: /a.md markdown/ }).click();
      const text = page.locator('textarea[data-document]');
      await text.evaluate(el => {
        const a = el as HTMLTextAreaElement;
        a.focus();
        a.setSelectionRange(30, 60);
        a.scrollTop = 650;
      });
      const scroll = await text.evaluate(el => ({
        top: el.scrollTop,
        start: (el as HTMLTextAreaElement).selectionStart,
        end: (el as HTMLTextAreaElement).selectionEnd,
      }));
      await mode(page, 'Advanced');
      await mode(page, 'Simple');
      assert.deepEqual(
        await text.evaluate(el => ({
          top: el.scrollTop,
          start: (el as HTMLTextAreaElement).selectionStart,
          end: (el as HTMLTextAreaElement).selectionEnd,
        })),
        scroll,
      );
      await mode(page, 'Advanced');
      const source = await addModule(page, 'source'),
        revisions = await page.request.get(`${base}/api/local/documents/${doc.id}/revisions`).then(r => r.json()),
        revision = revisions.at(-1).id;
      await moduleView(page, source)
        .getByLabel(/^Nguồn canvas/)
        .selectOption(doc.id);
      await moduleView(page, source)
        .getByLabel(/^Revision canvas/)
        .selectOption(revision);
      await moduleView(page, source).getByRole('button', { name: 'Mở trong Simple', exact: true }).click();
      await page.locator('#pm[data-workbench=simple]').waitFor();
      assert.equal(
        await page.getByLabel('Nguồn A', { exact: true }).inputValue(),
        revision,
        'handoff keeps the pinned revision rather than selecting CURRENT',
      );
      await mode(page, 'Advanced');
      await saveBoard(page);
      await drawer(page, 'set');
      const startup = page.getByRole('group', { name: 'Giao diện làm việc', exact: true });
      assert.equal(
        await startup.getByRole('button', { name: 'Advanced', exact: true }).getAttribute('aria-pressed'),
        'true',
      );
      const setting = page
        .locator('fieldset')
        .filter({ has: page.locator('legend', { hasText: 'Giao diện khi mở ứng dụng' }) });
      await setting.getByRole('button', { name: 'Simple', exact: true }).click();
      await page.reload();
      await page.locator('#pm[data-workbench=simple]').waitFor();
      await mode(page, 'Advanced');
      await drawer(page, 'set');
      await setting.getByRole('button', { name: 'Dùng lần trước', exact: true }).click();
      await mode(page, 'Simple');
      await page.reload();
      await page.locator('#pm[data-workbench=simple]').waitFor();
      await page.locator('#rail [data-tab=set]').click();
      await page.getByTestId('running-version').filter({ hasText: '0.6.0' }).waitFor();
      assert.match(await page.getByTestId('workbench-baselines').innerText(), /0\.5\.0[\s\S]*0\.1\.0-alpha\.1/);
      const context = await browser.newContext({ viewport: { width: 960, height: 640 } }),
        fresh = await context.newPage();
      await fresh.goto(base);
      await fresh.locator('#pm[data-workbench=advanced]').waitFor();
      await moduleView(fresh, source)
        .getByLabel(/^Revision canvas/)
        .waitFor();
      await fresh.waitForFunction(
        ({ id, revision }) =>
          document.querySelector<HTMLSelectElement>(
            `[data-node-instance="${id}"] select[aria-label^="Revision canvas"]`,
          )?.value === revision,
        { id: source, revision },
      );
      assert.equal(
        await moduleView(fresh, source)
          .getByLabel(/^Revision canvas/)
          .inputValue(),
        revision,
      );
      await fresh.getByRole('button', { name: 'English', exact: true }).click();
      await mode(fresh, 'Simple');
      await mode(fresh, 'Advanced');
      assert.equal(await fresh.locator('html').getAttribute('lang'), 'en');
      await drawer(fresh, 'set');
      await fresh.getByTestId('running-version').filter({ hasText: '0.6.0' }).waitFor();
      await fresh.getByText('The integrated build has no configured update channel.', { exact: false }).waitFor();
      const sizes = await fresh.locator('.workbench-controls').evaluate(el => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, viewport: innerWidth };
      });
      assert.ok(sizes.left >= 0 && sizes.right <= sizes.viewport, JSON.stringify(sizes));
      const saved = await fresh.request.get(`${base}/api/local/workspaces/${workspace.id}/studio`).then(r => r.json());
      assert.equal(saved.canvas.snapshot.nodes.find((n: any) => n.id === source).params.source.revisionId, revision);
      await context.close();
    }),
);
