import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, closeDrawer, connectInput, drawer, focusModule, moduleView } from './graph-helpers';

test(
  'text graph routing: independent A/B outputs, pinned revisions and Version workspace/area changes keep the right sources across late responses and restart',
  { timeout: 150000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-routing-')),
      root = path.join(directory, 'a'),
      other = path.join(directory, 'b');
    fs.mkdirSync(root);
    fs.mkdirSync(other);
    const file = path.join(root, 'AGENTS.md'),
      original = '\uFEFF# A\r\nOriginal A rule.\r\n',
      originalText = '# A\nOriginal A rule.\n';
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
    let release = () => {};
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(12000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const post = async (route: string, data: unknown) => {
        const response = await page.request.post(base + '/api/local' + route, { data });
        assert.ok(response.ok(), await response.text());
        return response.json();
      };
      const w = await post('/workspaces', { rootPath: root }),
        w2 = await post('/workspaces', { rootPath: other, activate: false }),
        scan = await post(`/workspaces/${w.id}/scan`, {}),
        doc = scan.documents[0];
      const versions = await post('/versions', {
          workspaceId: w.id,
          target: 'agents-md#A',
          status: 'active',
          suggestParents: false,
          items: [{ documentId: doc.id, expectedHash: doc.currentHash, label: 'v1.0', kind: 'major' }],
        }),
        revision = versions[0].revisionId;
      await page.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'advanced' }));
      });
      await page.goto(base);
      await page.waitForFunction(
        rootPath => document.querySelector('.studio-toolbar > small')?.textContent?.includes(rootPath),
        w.rootPath,
      );
      const source = async (text: string) => {
        const id = await addModule(page, 'source');
        await moduleView(page, id).getByRole('textbox').fill(text);
        return id;
      };
      const a = await source('Shared.\nA1.'),
        b = await source('Shared.\nB1.'),
        c = await source('Shared.\nC1.');
      const run = async (id: string) => {
        await focusModule(page, id);
        await moduleView(page, id).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
        await moduleView(page, id).getByRole('status').waitFor();
      };
      const compare = async (left: string, leftPort: string, right: string, rightPort = 'source') => {
        const id = await addModule(page, 'diff');
        await connectInput(page, id, 'A', left, leftPort);
        await connectInput(page, id, 'B', right, rightPort);
        await run(id);
        return id;
      };
      const router = await compare(a, 'source', b),
        onlyA = await compare(router, 'A', c),
        onlyB = await compare(router, 'B', c);
      const cleared = (id: string) =>
        page.waitForFunction(
          id => !document.querySelector(`[data-node-instance="${id}"]`)?.textContent?.includes('Đã phân giải'),
          id,
        );
      await focusModule(page, b);
      await moduleView(page, b).getByRole('textbox').fill('Shared.\nB2.');
      await cleared(onlyB);
      const aSurvivesB = await moduleView(page, onlyA).getByRole('status').isVisible();
      for (const id of [router, onlyA, onlyB]) await run(id);
      await focusModule(page, a);
      await moduleView(page, a).getByRole('textbox').fill('Shared.\nA2.');
      await cleared(onlyA);
      const bSurvivesA = await moduleView(page, onlyB).getByRole('status').isVisible();

      const version = async () => {
        const id = await addModule(page, 'ver'),
          view = moduleView(page, id);
        await view.getByLabel('Khu module', { exact: true }).selectOption('agents');
        await view.getByText(new RegExp(`Revision đầu ra: ${revision}`)).waitFor();
        return id;
      };
      const v1 = await version(),
        v2 = await version();
      await moduleView(page, v2).getByLabel('Khu module', { exact: true }).selectOption('agents');
      const sameAreaRetainsPin = await moduleView(page, v2)
        .getByText(new RegExp(`Revision đầu ra: ${revision}`))
        .isVisible();
      assert.equal(sameAreaRetainsPin, true, 'selecting the same area preserves the pinned revision');
      await moduleView(page, v2).getByLabel('Workspace module', { exact: true }).selectOption(w.id);
      const sameWorkspaceRetainsPin = await moduleView(page, v2)
        .getByText(new RegExp(`Revision đầu ra: ${revision}`))
        .isVisible();
      assert.equal(sameWorkspaceRetainsPin, true, 'selecting the same workspace preserves the pinned revision');
      const pinnedReader = await addModule(page, 'reader');
      await connectInput(page, pinnedReader, 'source', v2);
      const pinnedText = moduleView(page, pinnedReader).getByLabel('Văn bản module', { exact: true });
      await page.waitForFunction(
        ({ id, text }) =>
          document.querySelector<HTMLTextAreaElement>(`[data-node-instance="${id}"] textarea`)?.value === text,
        { id: pinnedReader, text: originalText },
      );
      const editor = await addModule(page, 'editor'),
        edit = moduleView(page, editor);
      await edit.getByLabel('Tài liệu module', { exact: true }).selectOption(doc.id);
      const draft = edit.getByLabel('Nội dung tài liệu', { exact: true });
      await draft.waitFor();
      await connectInput(page, onlyA, 'A', pinnedReader);
      await run(onlyA);
      await connectInput(page, onlyB, 'A', editor);
      await run(onlyB);
      const next = '# A\nEdited A rule.\n';
      await focusModule(page, editor);
      await draft.fill(next);
      await cleared(onlyB);
      const pinSurvivesDraft = await moduleView(page, onlyA).getByRole('status').isVisible(),
        liveCanRunAfterEdit = await moduleView(page, onlyB)
          .getByRole('button', { name: 'Phân giải A/B', exact: true })
          .isEnabled();
      assert.equal(liveCanRunAfterEdit, true, 'editing live text leaves a usable source without reconnecting the wire');
      await run(onlyB);
      await focusModule(page, editor);
      await edit.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await edit.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
      const liveSurvivesSave = await moduleView(page, onlyB).getByRole('status').isVisible(),
        pinSurvivesSave = await moduleView(page, onlyA).getByRole('status').isVisible();
      await page.waitForFunction(
        ({ id, text }) =>
          document.querySelector<HTMLTextAreaElement>(`[data-node-instance="${id}"] textarea`)?.value === text,
        { id: pinnedReader, text: originalText },
      );
      assert.equal(await pinnedText.inputValue(), originalText);
      assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF' + next.replace(/\n/g, '\r\n'));
      for (const id of [v1, v2])
        await moduleView(page, id)
          .getByText('file đã sửa tiếp', { exact: true })
          .first()
          .waitFor({ state: 'attached' });

      // The separate revision-history action must obey the same context boundary as the version tree.
      await connectInput(page, onlyB, 'A', v1);
      await run(onlyB);
      await focusModule(page, v1);
      const firstVersion = moduleView(page, v1);
      await firstVersion.getByLabel('Tài liệu module', { exact: true }).selectOption(doc.id);
      await firstVersion.getByRole('button', { name: 'Lịch sử lưu của file', exact: true }).click();
      await firstVersion.getByLabel('Revision cũ', { exact: true }).selectOption(revision);
      let snapshotStarted!: () => void;
      const snapshotPending = new Promise<void>(r => {
          snapshotStarted = r;
        }),
        snapshotHeld = new Promise<void>(r => {
          release = r;
        });
      const snapshotRoute = new RegExp(`/api/local/revisions/${revision}$`);
      await page.route(snapshotRoute, async request => {
        const response = await request.fetch();
        snapshotStarted();
        await snapshotHeld;
        await request.fulfill({ response });
      });
      await firstVersion.getByRole('button', { name: 'Đọc snapshot cũ', exact: true }).click();
      await snapshotPending;
      await firstVersion.getByLabel('Khu module', { exact: true }).selectOption('ci');
      const snapshotResponse = page.waitForResponse(response =>
        response.url().endsWith(`/api/local/revisions/${revision}`),
      );
      release();
      await snapshotResponse;
      await page.unroute(snapshotRoute);
      await page.waitForTimeout(100);
      const lateSnapshotIgnored =
        (await firstVersion.getByText(/^Revision đầu ra:/).count()) === 0 &&
        (await moduleView(page, onlyB).getByRole('button', { name: 'Phân giải A/B', exact: true }).isDisabled());
      await firstVersion.getByLabel('Khu module', { exact: true }).selectOption('agents');
      await firstVersion.getByRole('button', { name: 'Cây phiên bản', exact: true }).click();
      await firstVersion.getByText(new RegExp(`Revision đầu ra: ${revision}`)).waitFor();

      // Closing only the presentation retains a read in the same context.
      await firstVersion.getByRole('button', { name: 'Lịch sử lưu của file', exact: true }).click();
      let closedStarted!: () => void;
      const closedPending = new Promise<void>(r => {
          closedStarted = r;
        }),
        closedHeld = new Promise<void>(r => {
          release = r;
        });
      await page.route(snapshotRoute, async request => {
        const response = await request.fetch();
        closedStarted();
        await closedHeld;
        await request.fulfill({ response });
      });
      await firstVersion.getByRole('button', { name: 'Đọc snapshot cũ', exact: true }).click();
      await closedPending;
      await firstVersion.getByRole('button', { name: 'Đóng vùng Phiên bản', exact: true }).click();
      const closedResponse = page.waitForResponse(response =>
        response.url().endsWith(`/api/local/revisions/${revision}`),
      );
      release();
      await closedResponse;
      await page.unroute(snapshotRoute);
      await focusModule(page, v1);
      await firstVersion.getByTestId('snapshot-content').waitFor();
      const closedReadRetained =
        (await firstVersion.getByTestId('snapshot-content').innerText()).replace(/\r\n/g, '\n') === originalText;

      // A later pair wins over a held comparison of the previous pair.
      const currentRevision = await firstVersion.getByLabel('Revision mới', { exact: true }).inputValue();
      let diffStarted!: () => void;
      const diffPending = new Promise<void>(r => {
          diffStarted = r;
        }),
        diffHeld = new Promise<void>(r => {
          release = r;
        }),
        diffRoute = new RegExp(`/api/local/diff\\?old=${revision}&new=${currentRevision}$`);
      await page.route(diffRoute, async request => {
        const response = await request.fetch();
        diffStarted();
        await diffHeld;
        await request.fulfill({ response });
      });
      await firstVersion.getByRole('button', { name: 'So sánh', exact: true }).click();
      await diffPending;
      await firstVersion.getByLabel('Revision cũ', { exact: true }).selectOption(currentRevision);
      await firstVersion.getByRole('button', { name: 'So sánh', exact: true }).click();
      await firstVersion.getByText('Không có thay đổi', { exact: true }).waitFor();
      const diffResponse = page.waitForResponse(response => diffRoute.test(response.url()));
      release();
      await diffResponse;
      await page.unroute(diffRoute);
      await page.waitForTimeout(100);
      const lateDiffIgnored = await firstVersion.getByText('Không có thay đổi', { exact: true }).isVisible();
      await firstVersion.getByLabel('Revision cũ', { exact: true }).selectOption(revision);
      await firstVersion.getByRole('button', { name: 'Cây phiên bản', exact: true }).click();

      // Hold a real request from this instance, then change only its workspace.
      await connectInput(page, onlyB, 'A', v1);
      await run(onlyB);
      await focusModule(page, v1);
      await moduleView(page, v1).getByRole('button', { name: 'Đóng vùng Phiên bản', exact: true }).click();
      let started!: () => void;
      const pending = new Promise<void>(r => {
          started = r;
        }),
        held = new Promise<void>(r => {
          release = r;
        });
      let first = true;
      const route = new RegExp(`/api/local/versions\\?workspaceId=${w.id}$`);
      await page.route(route, async request => {
        if (!first) return request.continue();
        first = false;
        const response = await request.fetch();
        started();
        await held;
        await request.fulfill({ response });
      });
      await focusModule(page, v1);
      await pending;
      const loadedB = page.waitForResponse(response =>
        response.url().endsWith(`/api/local/versions?workspaceId=${w2.id}`),
      );
      await moduleView(page, v1).getByLabel('Workspace module', { exact: true }).selectOption(w2.id);
      await loadedB;
      const emptyWorkspaceHasNoSource = await moduleView(page, onlyB)
        .getByRole('button', { name: 'Phân giải A/B', exact: true })
        .isDisabled();
      const oldResponse = page.waitForResponse(response =>
        response.url().endsWith(`/api/local/versions?workspaceId=${w.id}`),
      );
      release();
      await oldResponse;
      await page.unroute(route);
      await page.waitForTimeout(100);
      const lateRowsIgnored = (await moduleView(page, v1).locator('.line li').count()) === 0;
      const otherInstanceRetained = await moduleView(page, v2)
        .getByText(new RegExp(`Revision đầu ra: ${revision}`))
        .isVisible();
      await connectInput(page, onlyA, 'A', v2);
      await run(onlyA);
      await focusModule(page, v2);
      await moduleView(page, v2).getByLabel('Khu module', { exact: true }).selectOption('ci');
      const emptyAreaHasNoSource = await moduleView(page, onlyA)
        .getByRole('button', { name: 'Phân giải A/B', exact: true })
        .isDisabled();
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'),
      );
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await focusModule(page, v1);
      assert.equal(await moduleView(page, v1).getByLabel('Workspace module', { exact: true }).inputValue(), w2.id);
      const restoredWorkspaceHasNoSource = await moduleView(page, onlyB)
        .getByRole('button', { name: 'Phân giải A/B', exact: true })
        .isDisabled();
      await focusModule(page, v2);
      assert.equal(await moduleView(page, v2).getByLabel('Khu module', { exact: true }).inputValue(), 'ci');
      const restoredAreaHasNoSource = await moduleView(page, onlyA)
        .getByRole('button', { name: 'Phân giải A/B', exact: true })
        .isDisabled();
      assert.deepEqual(
        {
          aSurvivesB,
          bSurvivesA,
          sameAreaRetainsPin,
          sameWorkspaceRetainsPin,
          pinSurvivesDraft,
          liveCanRunAfterEdit,
          liveSurvivesSave,
          pinSurvivesSave,
          lateSnapshotIgnored,
          closedReadRetained,
          lateDiffIgnored,
          emptyWorkspaceHasNoSource,
          lateRowsIgnored,
          otherInstanceRetained,
          emptyAreaHasNoSource,
          restoredWorkspaceHasNoSource,
          restoredAreaHasNoSource,
        },
        {
          aSurvivesB: true,
          bSurvivesA: true,
          sameAreaRetainsPin: true,
          sameWorkspaceRetainsPin: true,
          pinSurvivesDraft: true,
          liveCanRunAfterEdit: true,
          liveSurvivesSave: true,
          pinSurvivesSave: true,
          lateSnapshotIgnored: true,
          closedReadRetained: true,
          lateDiffIgnored: true,
          emptyWorkspaceHasNoSource: true,
          lateRowsIgnored: true,
          otherInstanceRetained: true,
          emptyAreaHasNoSource: true,
          restoredWorkspaceHasNoSource: true,
          restoredAreaHasNoSource: true,
        },
      );
      // An older board may already contain the stale workspace/pin pair. Keep its stored reference, but never execute that mismatched output.
      const saved = await page.request.get(`${base}/api/local/workspaces/${w.id}/studio`).then(r => r.json()),
        oldNode = saved.canvas.snapshot.nodes.find((n: any) => n.id === v1);
      oldNode.params.versionId = versions[0].id;
      oldNode.params.source = { documentId: doc.id, revisionId: revision, text: '' };
      const written = await page.request.put(`${base}/api/local/workspaces/${w.id}/studio/canvas`, {
        data: { expectedRevision: saved.canvas.revision, snapshot: saved.canvas.snapshot },
      });
      assert.ok(written.ok(), await written.text());
      await page.reload();
      await focusModule(page, v1);
      await moduleView(page, v1)
        .getByRole('alert')
        .filter({ hasText: 'Revision đã lưu thuộc workspace khác' })
        .waitFor();
      assert.equal(
        await moduleView(page, onlyB).getByRole('button', { name: 'Phân giải A/B', exact: true }).isDisabled(),
        true,
      );
      const retained = await page.request.get(`${base}/api/local/workspaces/${w.id}/studio`).then(r => r.json());
      assert.equal(retained.canvas.snapshot.nodes.find((n: any) => n.id === v1).params.source.revisionId, revision);
      const frozen = await page.request.get(`${base}/api/local/revisions/${revision}`).then(r => r.json());
      assert.equal(frozen.content.replace(/\r\n/g, '\n'), originalText);
      assert.equal(fs.readFileSync(file, 'utf8'), '\uFEFF' + next.replace(/\n/g, '\r\n'));
      assert.deepEqual(errors, []);
    } finally {
      release();
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
