import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright';
import type { ElectronApplication, Page } from 'playwright';
import { comparisonCorpus, basicComparisonFlow } from './m12-workflow';
import { drawer } from './graph-helpers';
import { addFolder, classicCompareNow, goHistory, goTab, language } from './ui-helpers';

const repo = path.resolve('.');
const url = 'http://127.0.0.1:43128';
function env(data: string) {
  const value: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: data, GEMINI_API_KEY: '' };
  delete value.ELECTRON_RUN_AS_NODE;
  return value;
}
async function launch(data: string, dev = false) {
  const fixture = await electron.launch({
    args: [repo, ...(dev ? ['--desktop-dev'] : [])],
    env: env(data),
    cwd: os.tmpdir(),
    timeout: 40000,
  });
  await fixture.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1;
  });
  return fixture;
}
async function pageOf(app: ElectronApplication) {
  const page = await app.firstWindow();
  page.setDefaultTimeout(10000);
  await page.locator('#rail').waitFor();
  return page;
}
async function assertClosed() {
  await assert.rejects(fetch(`${url}/api/local/workspaces`));
}
async function backendPid(app: ElectronApplication) {
  return app.evaluate(({ app }) => app.getAppMetrics().find(metric => metric.name === 'PromptManager Backend')!.pid);
}
async function assertExited(pid: number) {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail(`Backend process ${pid} is still alive`);
}

test(
  'M1.1 desktop: offline UI, native-picker boundary, save/search/history/diff, restart/draft and process cleanup',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-desktop-'));
    const data = path.join(directory, 'app-data'),
      root = path.join(directory, 'Tài liệu');
    fs.mkdirSync(root);
    const file = path.join(root, 'desktop.md');
    fs.writeFileSync(file, '# Desktop\noriginal text\n');
    let app: ElectronApplication | undefined;
    try {
      app = await launch(data, process.env.PROMPT_MANAGER_TEST_DEV === '1');
      let page = await pageOf(app);
      const pid = await backendPid(app);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const security = await app.evaluate(({ BrowserWindow }) => {
        const prefs = (BrowserWindow.getAllWindows()[0].webContents as any).getLastWebPreferences();
        return { node: prefs.nodeIntegration, isolation: prefs.contextIsolation, sandbox: prefs.sandbox };
      });
      assert.deepEqual(security, { node: false, isolation: true, sandbox: true });
      assert.equal(await page.evaluate(() => typeof (window as any).require), 'undefined');
      assert.deepEqual(await page.evaluate(() => Object.keys(window.promptManagerDesktop!)), [
        'chooseWorkspace',
        'setLanguage',
      ]);
      // SIMULATED DEPENDENCY: only OS dialog selection is supplied; real preload/IPC/API/core are exercised.
      await app.evaluate(({ dialog }, selected) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
      }, root);
      await drawer(page, 'files');
      await page.getByRole('button', { name: 'Mở workspace…', exact: true }).click();
      await goTab(page, 'edit');
      await page.getByRole('button', { name: /desktop.md markdown/ }).click();
      const editor = () => page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true });
      await editor().fill('# Desktop\nchanged desktop\n');
      await page.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
      assert.equal(fs.readFileSync(file, 'utf8'), '# Desktop\nchanged desktop\n');
      await page.getByLabel('Tìm nội dung').fill('changed desktop');
      await page.getByRole('button', { name: 'Tìm', exact: true }).click();
      await page.getByRole('button', { name: /desktop.md:2/ }).click();
      await goHistory(page);
      await page
        .getByRole('region', { name: 'Lịch sử revision' })
        .getByRole('button', { name: 'So sánh', exact: true })
        .click();
      await page.getByTestId('physical-diff').waitFor();
      await page.getByRole('button', { name: 'Đọc snapshot cũ', exact: true }).click();
      assert.match(await page.getByTestId('snapshot-content').innerText(), /original text/);
      await page.screenshot({
        path: path.join(
          repo,
          '.cache',
          process.env.PROMPT_MANAGER_TEST_DEV === '1' ? 'desktop-dev.png' : 'desktop.png',
        ),
      });
      const records = await (await fetch(`${url}/api/local/workspaces`)).json();
      const workspaceId = records.activeWorkspaceId;
      assert.equal(records.workspaces[0].rootPath, fs.realpathSync(root));
      assert.ok(fs.existsSync(path.join(data, 'workspace', 'workspace.sqlite')));
      assert.equal(fs.readdirSync(path.join(data, 'workspace', 'snapshots')).length, 2);
      // Persist an unsaved draft across an actual application shutdown/relaunch.
      await goTab(page, 'edit');
      await editor().fill('retained unsaved desktop draft');
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      await app.close();
      app = undefined;
      await assertClosed();
      await assertExited(pid);
      app = await launch(data);
      page = await pageOf(app);
      await page.getByRole('button', { name: /desktop.md markdown/ }).click();
      assert.equal(await editor().inputValue(), 'retained unsaved desktop draft');
      assert.equal((await (await fetch(`${url}/api/local/workspaces`)).json()).activeWorkspaceId, workspaceId);
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Bỏ draft / nạp lại', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'phục hồi draft' }).waitFor({ state: 'hidden' });
      // Missing/moved workspace stays registered and surfaces an error; no corpus reset.
      fs.renameSync(root, root + '-moved');
      await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
      await page.getByRole('alert').first().waitFor();
      assert.ok(fs.existsSync(file.replace(root, root + '-moved')));
      const denied = await fetch(`${url}/api/local/workspaces`, { headers: { Origin: 'https://untrusted.example' } });
      assert.equal(denied.status, 403);
      assert.deepEqual(errors, []);
      await app.close();
      app = undefined;
      await assertClosed();
      assert.match(fs.readFileSync(path.join(data, 'desktop.log'), 'utf8'), /backend ready/);
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

test(
  'M1.2 desktop: offline filter, candidates, pair comparison, independent panes and hunk navigation',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m12-desktop-'));
    const root = path.join(directory, 'corpus');
    comparisonCorpus(root);
    let app: ElectronApplication | undefined;
    try {
      app = await launch(path.join(directory, 'data'));
      const page = await pageOf(app);
      await classicCompareNow(page);
      await addFolder(page, root);
      await basicComparisonFlow(page);
      await app.close();
      app = undefined;
      await assertClosed();
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

test('Desktop language: native dialogs follow the window, also after a restart', { timeout: 60000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-desktop-language-'));
  let app: ElectronApplication | undefined;
  try {
    app = await launch(directory);
    let page = await pageOf(app);
    const title = async (button: string) => {
      await drawer(page, 'files');
      await app!.evaluate(({ dialog }) => {
        (dialog as any).showOpenDialog = async (_window: unknown, options: { title: string }) => {
          (globalThis as any).pmTitle = options.title;
          return { canceled: true, filePaths: [] };
        };
      });
      await page.getByRole('button', { name: button, exact: true }).click();
      for (let attempt = 0; attempt < 50; attempt++) {
        const value = await app!.evaluate(() => (globalThis as any).pmTitle);
        if (value) return value;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    };
    assert.equal(await title('Mở workspace…'), 'Mở workspace');
    await language(page, 'en');
    await drawer(page, 'files');
    await page.getByRole('button', { name: 'Open folder…', exact: true }).waitFor();
    await app.close();
    app = undefined;
    await assertClosed();
    assert.equal(fs.readFileSync(path.join(directory, 'language'), 'utf8'), 'en');
    app = await launch(directory);
    page = await app.firstWindow();
    await page.getByRole('button', { name: 'Open folder…', exact: true }).waitFor();
    assert.equal(await title('Open folder…'), 'Open folder');
  } finally {
    await app?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('M1.1 backend crash: visible error and bounded shutdown, no automatic respawn', { timeout: 30000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-desktop-crash-'));
  let app: ElectronApplication | undefined;
  try {
    app = await launch(directory);
    await pageOf(app);
    const pid = await backendPid(app);
    const messages: string[] = [];
    app.on('console', message => messages.push(message.text()));
    await app.evaluate(({ dialog }) => {
      dialog.showErrorBox = (_title, content) => {
        console.log('PM_FATAL:' + content);
      };
    });
    const exited = app.waitForEvent('close');
    process.kill(pid);
    await exited;
    app = undefined;
    assert.match(messages.join('\n'), /PM_FATAL:Backend đã dừng/);
    assert.equal(fs.readFileSync(path.join(directory, 'desktop.log'), 'utf8').match(/backend ready/g)?.length, 1);
    await assertClosed();
    await assertExited(pid);
  } finally {
    await app?.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test(
  'M1.1 startup: occupied loopback port and unwritable app-data surface fatal error without reset',
  { timeout: 30000 },
  async () => {
    // The harness substitutes only the blocking OS error dialog so the failure can be asserted unattended.
    const directory = fs.mkdtempSync(path.join(repo, '.cache', 'startup-'));
    const runtime = createRequire(import.meta.url)('electron') as string;
    const listener = net.createServer();
    await new Promise<void>(resolve => listener.listen(43128, '127.0.0.1', resolve));
    try {
      for (const mode of ['port', 'data']) {
        const result = path.join(directory, `${mode}.txt`),
          data = path.join(directory, mode);
        if (mode === 'data') fs.writeFileSync(data, 'preserve app-data fixture');
        const harness = path.join(directory, `${mode}.cjs`);
        fs.writeFileSync(
          harness,
          `const {app,dialog}=require('electron'); app.setAppPath(${JSON.stringify(repo)}); dialog.showErrorBox=(_title,text)=>require('node:fs').writeFileSync(${JSON.stringify(result)},text); require(${JSON.stringify(path.join(repo, 'desktop-dist/main.cjs'))});`,
        );
        const child = spawn(runtime, [harness], {
          cwd: os.tmpdir(),
          env: env(data),
          windowsHide: true,
          stdio: 'ignore',
        });
        const deadline = setTimeout(() => child.kill(), 10000);
        await once(child, 'exit');
        clearTimeout(deadline);
        assert.match(
          fs.readFileSync(result, 'utf8'),
          mode === 'port' ? /Cổng loopback 43128/ : /Không tạo được thư mục dữ liệu/,
        );
        if (mode === 'data') assert.equal(fs.readFileSync(data, 'utf8'), 'preserve app-data fixture');
      }
    } finally {
      await new Promise<void>(resolve => listener.close(() => resolve()));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

test(
  'M1.1 recovery: corrupt SQLite and unavailable snapshots report errors without resetting bytes',
  { timeout: 90000 },
  async () => {
    for (const failure of ['sqlite', 'snapshots']) {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-desktop-recovery-'));
      const data = path.join(directory, 'app-data');
      fs.mkdirSync(path.join(data, 'workspace'), { recursive: true });
      const target = path.join(data, 'workspace', failure === 'sqlite' ? 'workspace.sqlite' : 'snapshots');
      fs.writeFileSync(target, 'preserve this corrupt fixture');
      let app: ElectronApplication | undefined;
      try {
        app = await launch(data);
        const page = await pageOf(app);
        await page.getByRole('alert').filter({ hasText: 'không reset dữ liệu' }).waitFor();
        assert.equal(fs.readFileSync(target, 'utf8'), 'preserve this corrupt fixture');
        assert.match(fs.readFileSync(path.join(data, 'desktop.log'), 'utf8'), /storage failure/);
      } finally {
        await app?.close();
        fs.rmSync(directory, { recursive: true, force: true });
      }
      await assertClosed();
    }
  },
);

test(
  'M1.1 bundled M0: real HTTP transport to local provider fixture, key boundary, trial run and persisted settings',
  { timeout: 30000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-desktop-m0-'));
    const calls: any[] = [];
    const provider = http.createServer(async (req, res) => {
      let content = '';
      for await (const chunk of req) content += chunk;
      calls.push({ authorization: req.headers.authorization, body: JSON.parse(content) });
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          choices: [{ message: { content: 'Packaged provider fixture' } }],
          usage: { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 },
        }),
      );
    });
    await new Promise<void>(resolve => provider.listen(0, '127.0.0.1', resolve));
    let app: ElectronApplication | undefined;
    const post = async (route: string, body: unknown) => {
      const res = await fetch(url + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.ok([200, 201].includes(res.status), `HTTP ${res.status}`);
      return res.json();
    };
    try {
      app = await launch(directory);
      await pageOf(app);
      const key = 'desktop-fixture-only';
      const state = await post('/api/ai/state', {
        providers: {
          openai: {
            enabled: true,
            apiKey: key,
            baseUrl: `http://127.0.0.1:${(provider.address() as net.AddressInfo).port}/v1`,
            defaultModel: 'fixture-model',
          },
        },
      });
      assert.equal(JSON.stringify(state).includes(key), false);
      const result = await post('/api/ai/run', { provider: 'openai', model: 'fixture-model', text: 'Hello Fixture' });
      assert.equal(result.success, true);
      assert.equal(result.text, 'Packaged provider fixture');
      assert.equal(result.tokensUsed, 7);
      assert.equal(calls[0].authorization, `Bearer ${key}`);
      assert.equal(calls[0].body.model, 'fixture-model');
      assert.equal(fs.readFileSync(path.join(directory, 'desktop.log'), 'utf8').includes(key), false);
      await app.close();
      app = undefined;
      app = await launch(directory);
      await pageOf(app);
      const kept = await (await fetch(url + '/api/ai/state')).json();
      assert.equal(kept.providers.openai.hasApiKey, true);
      assert.equal(kept.providers.openai.defaultModel, 'fixture-model');
      assert.ok(fs.existsSync(path.join(directory, 'db.json')));
    } finally {
      await app?.close();
      await new Promise<void>(resolve => provider.close(() => resolve()));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);

test(
  'remake identity: default app-data path belongs to PromptManager, independently of the legacy name',
  { timeout: 20000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-remake-identity-'));
    try {
      const result = path.join(directory, 'identity.json'),
        harness = path.join(directory, 'identity.cjs');
      fs.writeFileSync(
        harness,
        `const {app}=require('electron'); app.setAppPath(${JSON.stringify(repo)}); app.setPath('appData',${JSON.stringify(directory)}); app.requestSingleInstanceLock=()=>false; require(${JSON.stringify(path.join(repo, 'desktop-dist/main.cjs'))}); require('node:fs').writeFileSync(${JSON.stringify(result)},JSON.stringify({name:app.getName(),data:app.getPath('userData')}));`,
      );
      const childEnv = env(directory);
      delete childEnv.PROMPT_MANAGER_USER_DATA;
      const child = spawn(createRequire(import.meta.url)('electron'), [harness], {
        cwd: os.tmpdir(),
        env: childEnv,
        windowsHide: true,
        stdio: 'ignore',
      });
      const deadline = setTimeout(() => child.kill(), 10000);
      await once(child, 'exit');
      clearTimeout(deadline);
      assert.deepEqual(JSON.parse(fs.readFileSync(result, 'utf8')), {
        name: 'PromptManager',
        data: path.join(directory, 'PromptManager'),
      });
      assert.equal(fs.existsSync(path.join(directory, 'Prompt Manager')), false);
    } finally {
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
