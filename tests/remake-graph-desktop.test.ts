import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { _electron as electron } from 'playwright';
import type { ElectronApplication } from 'playwright';
import { WorkspaceStore } from '../backend/workspace';
import { TrialStore } from '../backend/trial';
import { SURFACES } from '../src/trial-types';
import type { CanvasSnapshot } from '../src/trial-types';
import { addModule, closeDrawer, connectInput, drawer, focusModule, moduleView } from './graph-helpers';

test(
  'text graph Electron: a real v1 profile converts safely, keeps manifest/draft bytes, stores connectors and multiple modules, and reopens after process restart',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-electron-')),
      profile = path.join(directory, 'profile'),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'a.md'),
      original = '\uFEFF# Rules\r\nKeep every rule.\r\nOld sentence.\r\n';
    fs.writeFileSync(file, original);
    const dataDir = path.join(profile, 'workspace'),
      seed = new WorkspaceStore(dataDir),
      workspace = seed.register(root),
      doc = seed.scan(workspace.id).documents[0],
      trialStore = new TrialStore(seed);
    const config = trialStore.config(workspace.id, {
        expectedRevision: 0,
        value: {
          name: 'Original config',
          kind: 'agents',
          route: 'api',
          provider: 'openai',
          model: 'fixture-only',
          effort: '',
          target: '',
          sampleWorkspaceId: '',
        },
      }),
      scenario = trialStore.scenario(workspace.id, {
        expectedRevision: 0,
        value: { name: 'Original scenario', task: 'Edit one sentence.', expected: 'Keep other rules.' },
      });
    const rightText = '# Rules\nKeep every rule.\nNew sentence.\n',
      left = { kind: 'current' as const, documentId: doc.id },
      right = { kind: 'text' as const, text: rightText },
      diff = seed.compare(left, right);
    const manifest = trialStore.prepare(workspace.id, {
      name: 'Original frozen manifest',
      confirmed: true,
      configId: config.id,
      configRevision: 1,
      scenarioId: scenario.id,
      scenarioRevision: 1,
      left,
      right,
      leftHash: diff.left.contentHash,
      rightHash: diff.right.contentHash,
    });
    const oldCanvas: CanvasSnapshot = {
      version: 1,
      nodes: ['A', 'B', 'editor', 'delta', 'config', 'scenario', 'trial', 'reader'].map((id: any, i) => ({
        id,
        position: { x: (i % 3) * 760, y: Math.floor(i / 3) * 600 },
        width: id === 'A' || id === 'B' ? 480 : 720,
      })),
      active: ['A', 'B', 'editor', 'delta', 'config', 'scenario', 'trial'],
      placement: Object.fromEntries(
        SURFACES.map(id => [id, id === 'trial' ? 'docked' : 'floating']),
      ) as CanvasSnapshot['placement'],
      reading: 'document',
      viewport: { x: 10, y: 10, zoom: 0.4 },
      comparison: {
        left: { documentId: doc.id, revisionId: '', text: '' },
        right: { documentId: '', revisionId: '', text: rightText },
        candidates: [doc.id],
        run: 7,
      },
      configId: config.id,
      scenarioId: scenario.id,
      manifestId: manifest.id,
    };
    trialStore.saveCanvas(workspace.id, { expectedRevision: 0, snapshot: oldCanvas });
    seed.saveDraft(doc.id, 'Original recovered draft', doc.currentHash);
    const canvasKey = `studio:m3:${workspace.id}:canvas`,
      rawV1 = seed.db.prepare('SELECT value FROM state WHERE key=?').get(canvasKey)!.value;
    seed.close();
    const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: profile, GEMINI_API_KEY: '' };
    delete env.ELECTRON_RUN_AS_NODE;
    const launch = () => electron.launch({ args: [path.resolve('.')], cwd: directory, env, timeout: 40000 });
    let app: ElectronApplication | undefined;
    try {
      app = await launch();
      let page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.locator('#pm[data-workbench=advanced]').waitFor();
      await page.locator('#rail').waitFor();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      assert.ok((await page.locator('#rail').boundingBox())!.width < 70);
      await focusModule(page, 'config');
      assert.equal(
        await moduleView(page, 'config').getByLabel('Tên cấu hình', { exact: true }).inputValue(),
        'Original config',
      );
      await focusModule(page, 'trial');
      assert.match(
        await moduleView(page, 'trial').getByTestId('frozen-manifest').innerText(),
        /Original frozen manifest/,
      );
      await focusModule(page, 'editor');
      assert.equal(
        await page.locator('.react-flow__node[data-id=editor] [data-module-kind=diff]').count(),
        1,
        'the old Editor hub is now a Compare instance',
      );
      await moduleView(page, 'editor').getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
      await moduleView(page, 'delta').getByTestId('delta-group').first().waitFor({ state: 'attached' });
      const second = await addModule(page, 'diff');
      assert.equal(
        await moduleView(page, second).getByRole('button', { name: 'Phân giải A/B', exact: true }).isEnabled(),
        false,
      );
      await connectInput(page, second, 'A', 'A');
      await connectInput(page, second, 'B', 'B');
      await moduleView(page, second).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
      await moduleView(page, second).getByRole('status').waitFor();
      const editor = await addModule(page, 'editor');
      await moduleView(page, editor).getByLabel('Tài liệu module', { exact: true }).selectOption(doc.id);
      await moduleView(page, editor).getByLabel('Nội dung tài liệu', { exact: true }).waitFor();
      assert.equal(
        await moduleView(page, editor).getByLabel('Nội dung tài liệu', { exact: true }).inputValue(),
        'Original recovered draft',
      );
      await focusModule(page, second);
      await moduleView(page, second).getByRole('button', { name: 'Đóng vùng So sánh', exact: true }).click();
      await focusModule(page, 'config');
      await moduleView(page, 'config')
        .getByLabel('Tên cấu hình', { exact: true })
        .fill('Unsaved form retained by board');
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'),
      );
      let loaded = await page.evaluate(
        async id => (await fetch(`/api/local/workspaces/${id}/studio`)).json(),
        workspace.id,
      );
      assert.equal(loaded.canvas.snapshot.version, 2);
      assert.deepEqual(loaded.manifests[0], manifest);
      const saved = loaded.canvas;
      assert.equal(
        loaded.configs[0].name,
        'Original config',
        'saving the board does not publish a dirty form as a configuration record',
      );
      await app.evaluate(({ dialog, BrowserWindow }) => {
        (globalThis as any).graphPrompt = null;
        dialog.showMessageBoxSync = ((...args: any[]) => {
          (globalThis as any).graphPrompt = args.at(-1);
          return 0;
        }) as any;
        BrowserWindow.getAllWindows()[0].close();
      });
      for (let i = 0; i < 30 && !(await app.evaluate(() => (globalThis as any).graphPrompt)); i++)
        await new Promise(r => setTimeout(r, 50));
      assert.match((await app.evaluate(() => (globalThis as any).graphPrompt)).detail, /canvas/);
      assert.equal(
        await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
        1,
        'Stay cancels the actual native close',
      );
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      await page.evaluate(() => localStorage.clear());
      await app.close();
      app = await launch();
      page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      page.on('pageerror', e => errors.push(e.message));
      await page.locator('#rail').waitFor();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      assert.equal(await page.locator(`.react-flow__node[data-id="${second}"]`).count(), 0);
      await focusModule(page, editor);
      assert.equal(
        await moduleView(page, editor).getByLabel('Nội dung tài liệu', { exact: true }).inputValue(),
        'Original recovered draft',
      );
      await focusModule(page, 'config');
      assert.equal(
        await moduleView(page, 'config').getByLabel('Tên cấu hình', { exact: true }).inputValue(),
        'Unsaved form retained by board',
      );
      await focusModule(page, 'trial');
      assert.match(
        await moduleView(page, 'trial').getByTestId('frozen-manifest').innerText(),
        /Original frozen manifest/,
      );
      loaded = await page.evaluate(
        async id => (await fetch(`/api/local/workspaces/${id}/studio`)).json(),
        workspace.id,
      );
      assert.deepEqual(loaded.canvas, saved);
      assert.deepEqual(loaded.manifests[0], manifest);
      await app.close();
      app = undefined;
      const db = new DatabaseSync(path.join(dataDir, 'workspace.sqlite'));
      try {
        assert.equal(db.prepare('SELECT value FROM state WHERE key=?').get(canvasKey + ':legacy:v1')!.value, rawV1);
        assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, 5);
        assert.equal(db.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok');
      } finally {
        db.close();
      }
      assert.equal(fs.readFileSync(file, 'utf8'), original);
      assert.deepEqual(errors, []);
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
