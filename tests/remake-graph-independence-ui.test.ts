import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, connectInput, focusModule, moduleView } from './graph-helpers';
import { providerFixture } from './m2-workflow';
import { language } from './ui-helpers';

test(
  'text graph independence: Audit results follow their own sources, send actions preserve existing wires, and Versions validates file inputs',
  { timeout: 150000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-independent-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const fileA = path.join(root, 'AGENTS.md'),
      fileB = path.join(root, 'b.md'),
      originalA = '\uFEFF# A\r\nFirst module text.\r\n';
    fs.writeFileSync(fileA, originalA);
    fs.writeFileSync(fileB, '# B\nSecond module text.\n');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { startServer, localWorkspaceApi } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const fixture = await providerFixture(),
      browser = await chromium.launch({ channel: 'msedge', headless: true });
    let release = () => {};
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const post = async (url: string, data: unknown) => {
        const response = await page.request.post(base + url, { data });
        assert.ok(response.ok(), await response.text());
        return response.json();
      };
      const w = await post('/api/local/workspaces', { rootPath: root }),
        scan = await post(`/api/local/workspaces/${w.id}/scan`, {}),
        docA = scan.documents.find((d: any) => d.relativePath === 'AGENTS.md'),
        docB = scan.documents.find((d: any) => d.relativePath === 'b.md');
      const versions = await post('/api/local/versions', {
          workspaceId: w.id,
          target: 'agents-md#A',
          status: 'active',
          suggestParents: false,
          items: [{ documentId: docA.id, expectedHash: docA.currentHash, label: 'v1.0', kind: 'major' }],
        }),
        revision = versions[0].revisionId;
      await post('/api/ai/state', {
        providers: {
          openai: { enabled: true, apiKey: 'fixture-only', baseUrl: fixture.baseUrl, defaultModel: 'fixture-model' },
        },
      });
      await page.goto(base);
      await page.locator('#rail').waitFor();
      const one = await addModule(page, 'audit'),
        two = await addModule(page, 'audit'),
        first = moduleView(page, one),
        second = moduleView(page, two);
      const run = async (id: string) => {
        await focusModule(page, id);
        const view = moduleView(page, id);
        await view.getByRole('button', { name: 'Nhờ AI kiểm tra', exact: true }).click();
        await view.getByLabel('Provider thao tác').selectOption('openai');
        await view.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
        await view.getByTestId('operation-output').waitFor();
      };
      await focusModule(page, one);
      await first.getByLabel('Dán prompt cần kiểm tra', { exact: true }).fill('Independent pasted passage.');
      await first.getByRole('button', { name: 'Dùng văn bản dán', exact: true }).click();
      await run(one);
      const editorB = await addModule(page, 'editor'),
        eb = moduleView(page, editorB);
      await eb.getByLabel('Tài liệu module', { exact: true }).selectOption(docB.id);
      const textB = eb.getByLabel('Nội dung tài liệu', { exact: true });
      await textB.waitFor();
      const resultSurvivesOpen = (await first.getByTestId('operation-output').count()) === 1;
      const saveB = async (text: string) => {
        await focusModule(page, editorB);
        await textB.fill(text);
        await eb.getByRole('button', { name: 'Lưu file', exact: true }).click();
        await eb.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
      };
      await run(one);
      await saveB('# B\nUnrelated saved text.\n');
      const resultSurvivesSave = (await first.getByTestId('operation-output').count()) === 1;
      let started!: () => void;
      const pending = new Promise<void>(r => {
          started = r;
        }),
        held = new Promise<void>(r => {
          release = r;
        });
      await page.route('**/api/local/llm-operation', async route => {
        const response = await route.fetch();
        started();
        await held;
        await route.fulfill({ response });
      });
      await focusModule(page, one);
      await first.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
      await pending;
      await saveB('# B\nAnother unrelated save.\n');
      const response = page.waitForResponse(r => r.url().endsWith('/api/local/llm-operation'));
      release();
      await response;
      await page.unroute('**/api/local/llm-operation');
      await page.waitForTimeout(100);
      const pendingSurvivesSave = (await first.getByTestId('operation-output').count()) === 1;

      const editorA = await addModule(page, 'editor'),
        ea = moduleView(page, editorA);
      await ea.getByLabel('Tài liệu module', { exact: true }).selectOption(docA.id);
      const textA = ea.getByLabel('Nội dung tài liệu', { exact: true });
      await textA.waitFor();
      const select = async (id: string) => {
        await focusModule(page, id);
        const text = moduleView(page, id).getByLabel('Nội dung tài liệu', { exact: true });
        await text.evaluate((el: HTMLTextAreaElement) => {
          el.focus();
          el.setSelectionRange(0, el.value.length);
          el.dispatchEvent(new Event('select', { bubbles: true }));
        });
        await text.press('Shift');
      };
      await select(editorA);
      await select(editorB);
      await connectInput(page, one, 'selection', editorA, 'selection');
      await connectInput(page, two, 'selection', editorB, 'selection');
      const saved = async () => {
        const ack = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/studio/canvas'));
        await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
        assert.ok((await ack).ok());
        return page.request.get(`${base}/api/local/workspaces/${w.id}/studio`).then(r => r.json());
      };
      const selectionEdges = (data: any) =>
        data.canvas.snapshot.edges
          .filter((e: any) => e.targetHandle === 'selection')
          .sort((a: any, b: any) => a.id.localeCompare(b.id));
      const before = selectionEdges(await saved());
      await select(editorB);
      await eb.getByRole('button', { name: 'Đưa sang Kiểm tra', exact: true }).click();
      const sendKeepsWires = JSON.stringify(selectionEdges(await saved())) === JSON.stringify(before);
      await focusModule(page, two);
      await second.getByRole('button', { name: 'Đóng vùng Kiểm tra', exact: true }).click();
      await select(editorB);
      await eb.getByRole('button', { name: 'Đưa sang Kiểm tra', exact: true }).click();
      await second.waitFor();
      assert.deepEqual(
        selectionEdges(await saved()),
        before,
        'reopen the existing destination without replacing its wire',
      );
      const editorC = await addModule(page, 'editor'),
        ec = moduleView(page, editorC);
      await ec.getByLabel('Tài liệu module', { exact: true }).selectOption(docA.id);
      await ec.getByLabel('Nội dung tài liệu', { exact: true }).waitFor();
      await select(editorC);
      await ec.getByRole('button', { name: 'Đưa sang Kiểm tra', exact: true }).click();
      const extra = await saved(),
        made = extra.canvas.snapshot.nodes.filter((n: any) => n.role === 'audit' && n.id !== one && n.id !== two);
      assert.equal(made.length, 1, 'occupied inputs require a new instance');
      assert.deepEqual(
        selectionEdges(extra).filter((e: any) => e.target !== made[0].id),
        before,
      );
      await select(editorC);
      await ec.getByRole('button', { name: 'Đưa sang Kiểm tra', exact: true }).click();
      assert.deepEqual(selectionEdges(await saved()), selectionEdges(extra), 'repeated send is idempotent');
      await connectInput(page, made[0].id, 'selection');
      await select(editorC);
      await ec.getByRole('button', { name: 'Đưa sang Kiểm tra', exact: true }).click();
      const reused = await saved();
      assert.equal(
        reused.canvas.snapshot.nodes.filter((n: any) => n.role === 'audit').length,
        3,
        'reuse a visible free input',
      );
      assert.deepEqual(
        selectionEdges(reused).filter((e: any) => e.target !== made[0].id),
        before,
      );

      // A result against CURRENT must still expire when its own buffer changes.
      await focusModule(page, two);
      await second.getByRole('button', { name: 'Giữ vùng chọn', exact: true }).click();
      await run(two);
      await focusModule(page, editorA);
      await textA.fill('# A\nUnrelated draft.\n');
      assert.equal(
        await second.getByTestId('operation-output').count(),
        1,
        'another document draft is outside this operation',
      );
      await focusModule(page, editorB);
      await textB.fill('# B\nChanged selected source.\n');
      await second.getByTestId('operation-output').waitFor({ state: 'detached' });
      await second.getByRole('status').filter({ hasText: 'Vùng chọn đã cũ' }).waitFor({ state: 'attached' });
      await textB.fill('# B\nAnother unrelated save.\n');
      await focusModule(page, editorA);
      await textA.fill('# A\nFirst module text.\n');
      await run(two);
      let ownStarted!: () => void;
      const ownPending = new Promise<void>(r => {
          ownStarted = r;
        }),
        ownHeld = new Promise<void>(r => {
          release = r;
        });
      await page.route('**/api/local/llm-operation', async route => {
        const response = await route.fetch();
        ownStarted();
        await ownHeld;
        await route.fulfill({ response });
      });
      await second.getByRole('button', { name: 'Chạy thao tác', exact: true }).click();
      await ownPending;
      await focusModule(page, editorB);
      await textB.fill('# B\nChanged while pending.\n');
      const ownResponse = page.waitForResponse(r => r.url().endsWith('/api/local/llm-operation'));
      release();
      await ownResponse;
      await page.unroute('**/api/local/llm-operation');
      await page.waitForTimeout(100);
      assert.equal(
        await second.getByTestId('operation-output').count(),
        0,
        'a late response cannot revive an invalid CURRENT result',
      );
      await textB.fill('# B\nAnother unrelated save.\n');

      const version = await addModule(page, 'ver'),
        view = moduleView(page, version);
      await view.getByLabel('Khu module', { exact: true }).selectOption('agents');
      await view.getByText(new RegExp(`Revision đầu ra: ${revision}`)).waitFor();
      const comparison = await addModule(page, 'diff'),
        compare = moduleView(page, comparison);
      await connectInput(page, comparison, 'A', version);
      await connectInput(page, comparison, 'B', editorB, 'saved');
      assert.equal(await compare.getByRole('button', { name: 'Phân giải A/B', exact: true }).isEnabled(), true);
      await connectInput(page, version, 'source', editorA);
      await view.getByRole('button', { name: 'Lịch sử lưu của file', exact: true }).click();
      const invalidSourceExplained =
        (await view
          .getByRole('alert')
          .filter({ hasText: 'Phiên bản cần nguồn file hoặc revision có định danh tài liệu' })
          .count()) === 1;
      const invalidSourceBlocked = await compare
        .getByRole('button', { name: 'Phân giải A/B', exact: true })
        .isDisabled();
      assert.equal(await view.getByLabel('Revision cũ', { exact: true }).count(), 0);
      const snapshot = await saved(),
        pinned = snapshot.canvas.snapshot.nodes.find((n: any) => n.id === version).params.source;
      const pinRetained = pinned.revisionId === revision;
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await focusModule(page, version);
      const restoredInputExplained =
        (await view
          .getByRole('alert')
          .filter({ hasText: 'Phiên bản cần nguồn file hoặc revision có định danh tài liệu' })
          .count()) === 1;
      assert.equal(
        await view.getByLabel('Đầu vào source', { exact: true }).inputValue(),
        `${editorA}::source`,
        'saved wires are retained, including incompatible inputs',
      );
      await language(page, 'en');
      assert.equal(
        await view
          .getByRole('alert')
          .filter({ hasText: 'The Versions module requires a file or revision reference' })
          .count(),
        1,
      );
      await language(page, 'vi');
      await connectInput(page, version, 'source', editorA, 'saved');
      await view.getByRole('button', { name: 'Lịch sử lưu của file', exact: true }).click();
      await view.getByLabel('Revision cũ', { exact: true }).waitFor();
      assert.equal(await view.getByLabel('Tài liệu module', { exact: true }).inputValue(), docA.id);
      const savedInputWorks = await compare.getByRole('button', { name: 'Phân giải A/B', exact: true }).isEnabled();
      assert.equal(fs.readFileSync(fileA, 'utf8'), originalA);
      // A pinned revision is independent of later changes to its file and buffer.
      await connectInput(page, two, 'selection');
      await connectInput(page, two, 'source', version);
      await second.getByTestId('pending-selection').waitFor();
      await second.getByRole('button', { name: 'Giữ vùng chọn', exact: true }).click();
      await run(two);
      await focusModule(page, editorA);
      await textA.fill('# A\nSaved after the pinned revision.\n');
      assert.equal(await second.getByTestId('operation-output').count(), 1);
      await ea.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await ea.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
      assert.equal(await second.getByTestId('operation-output').count(), 1);
      const frozen = await page.request.get(`${base}/api/local/revisions/${revision}`).then(r => r.json());
      assert.equal(frozen.content.replace(/\r\n/g, '\n'), '# A\nFirst module text.\n');
      assert.equal(fs.readFileSync(fileA, 'utf8'), '\uFEFF# A\r\nSaved after the pinned revision.\r\n');
      const source = await addModule(page, 'source'),
        sv = moduleView(page, source);
      await sv.getByLabel(/^Nguồn canvas/).selectOption(docA.id);
      await sv.getByLabel(/^Revision canvas/).selectOption(revision);
      await connectInput(page, version, 'source', source);
      await view.getByLabel('Revision cũ', { exact: true }).waitFor();
      await focusModule(page, source);
      await sv.getByLabel(/^Nguồn canvas/).selectOption('');
      await view
        .getByRole('alert')
        .filter({ hasText: 'Phiên bản cần nguồn file hoặc revision có định danh tài liệu' })
        .waitFor({ state: 'attached' });
      assert.equal(
        await compare.getByRole('button', { name: 'Phân giải A/B', exact: true }).isDisabled(),
        true,
        'a previously valid wire can become incompatible',
      );
      const unavailable = await addModule(page, 'reader');
      await connectInput(page, version, 'source', unavailable, 'saved');
      await view.getByRole('alert').filter({ hasText: 'Nguồn đang nối chưa sẵn sàng' }).waitFor();
      assert.equal(await compare.getByRole('button', { name: 'Phân giải A/B', exact: true }).isDisabled(), true);
      await connectInput(page, version, 'source');
      assert.equal(await view.getByLabel('Tài liệu module', { exact: true }).isEnabled(), true);
      await view.getByLabel('Tài liệu module', { exact: true }).selectOption(docA.id);
      await view.getByLabel('Revision cũ', { exact: true }).waitFor();
      assert.equal(await compare.getByRole('button', { name: 'Phân giải A/B', exact: true }).isEnabled(), true);
      assert.equal(fs.readFileSync(fileB, 'utf8'), '# B\nAnother unrelated save.\n');
      assert.deepEqual(errors, []);
      assert.deepEqual(
        {
          resultSurvivesOpen,
          resultSurvivesSave,
          pendingSurvivesSave,
          sendKeepsWires,
          invalidSourceExplained,
          invalidSourceBlocked,
          pinRetained,
          restoredInputExplained,
          savedInputWorks,
        },
        {
          resultSurvivesOpen: true,
          resultSurvivesSave: true,
          pendingSurvivesSave: true,
          sendKeepsWires: true,
          invalidSourceExplained: true,
          invalidSourceBlocked: true,
          pinRetained: true,
          restoredInputExplained: true,
          savedInputWorks: true,
        },
      );
    } finally {
      release();
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      await fixture.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
