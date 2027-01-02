import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { newGraphNode } from '../src/graph';
import { drawer, focusModule, moduleView } from './graph-helpers';

/** An OpenAI-compatible stand-in that answers from the system instruction and can hold its answers back. */
async function provider() {
  const seen: any[] = [],
    held: (() => void)[] = [];
  let hold = false,
    dropped = 0;
  const server = http.createServer(async (req, res) => {
    // The app closed this request before it was answered, as it does when a run is stopped.
    res.on('close', () => {
      if (!res.writableEnded) dropped++;
    });
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = JSON.parse(text);
    seen.push(body);
    if (hold) await new Promise<void>(r => held.push(r));
    if (res.destroyed) return;
    const french = body.messages[0].content.includes('French');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ model: body.model, choices: [{ message: { content: french ? 'bonjour' : 'hello' } }] }));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${(server.address() as any).port}/v1`,
    seen,
    dropped: () => dropped,
    hold: (on: boolean) => (hold = on),
    release: () => held.splice(0).forEach(r => r()),
    close: () =>
      new Promise<void>(r => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

test(
  'a trial manifest runs from the canvas through the API, keeps running when its view closes or the board changes, and restores its results without calling again',
  { timeout: 180000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-trial-run-ui-')),
      fake = await provider();
    for (const name of ['a', 'b']) fs.mkdirSync(path.join(directory, name));
    fs.writeFileSync(path.join(directory, 'a', 'AGENTS.md'), 'Version A: always answer in French.');
    fs.writeFileSync(path.join(directory, 'b', 'file.md'), 'Board b.');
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
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      page.setDefaultTimeout(12000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'advanced' }));
      });
      const post = (route: string, data: unknown) =>
        page.request.post(`${base}${route}`, { data }).then(async r => {
          assert.ok(r.ok(), await r.text());
          return r.json();
        });
      await post('/api/ai/state', {
        providers: { custom: { enabled: true, baseUrl: fake.url, apiKey: 'fixture-key', defaultModel: 'fixture' } },
      });
      const register = async (name: string) => {
        const w = await post('/api/local/workspaces', { rootPath: path.join(directory, name), activate: name === 'a' });
        await post(`/api/local/workspaces/${w.id}/scan`, { activate: false });
        return w;
      };
      const a = await register('a'),
        b = await register('b');
      const doc = (await post(`/api/local/workspaces/${a.id}/scan`, { activate: true })).documents[0];
      const config = await post(`/api/local/workspaces/${a.id}/studio/configs`, {
        expectedRevision: 0,
        value: {
          name: 'API run',
          kind: 'agents',
          route: 'api',
          provider: 'custom',
          model: 'fixture-model',
          effort: '',
          target: '',
          sampleWorkspaceId: '',
        },
      });
      const scenario = await post(`/api/local/workspaces/${a.id}/studio/scenarios`, {
        expectedRevision: 0,
        value: { name: 'Greeting', task: 'Greet the user.', expected: 'Must have: bonjour\nAnswer politely.' },
      });
      const left = { kind: 'current', documentId: doc.id },
        right = { kind: 'text', text: 'Version B: always answer in English.' },
        diff = await post('/api/local/diff', { left, right });
      const manifest = await post(`/api/local/workspaces/${a.id}/studio/manifests`, {
        name: 'Greeting trial',
        confirmed: true,
        configId: config.id,
        configRevision: config.revision,
        scenarioId: scenario.id,
        scenarioRevision: scenario.revision,
        left,
        right,
        leftHash: diff.left.contentHash,
        rightHash: diff.right.contentHash,
      });
      for (const [w, nodes] of [
        [a, [newGraphNode('trial', 'trial', { x: 60, y: 40 }, { manifestId: manifest.id })]],
        [
          b,
          [
            newGraphNode(
              'source',
              'source-b',
              { x: 60, y: 60 },
              { source: { documentId: '', revisionId: '', text: 'Board b.' } },
            ),
          ],
        ],
      ] as const)
        assert.ok(
          (
            await page.request.put(`${base}/api/local/workspaces/${w.id}/studio/canvas`, {
              data: {
                expectedRevision: 0,
                snapshot: { version: 2, nodes, edges: [], viewport: { x: 20, y: 20, zoom: 0.85 } },
              },
            })
          ).ok(),
        );
      const calls = async () =>
        (
          await page.request
            .get(`${base}/api/local/workspaces/${a.id}/studio/manifests/${manifest.id}/runs`)
            .then(r => r.json())
        ).flatMap((r: any) => r.calls);
      const runs = () => moduleView(page, 'trial').getByTestId('manifest-runs');

      await page.goto(base);
      await page.locator('#rail').waitFor();
      await runs().waitFor();
      assert.match(await runs().innerText(), /system instruction/);

      // Start, then close the view and change board while the provider still holds its first answer.
      fake.hold(true);
      await runs().getByRole('button', { name: 'Chạy phiên thử', exact: true }).click();
      await runs().getByRole('status').filter({ hasText: 'Đang chạy bản A, lần 1' }).waitFor();
      await page
        .getByRole('button', { name: /^Đóng node/ })
        .first()
        .click();
      await moduleView(page, 'trial').waitFor({ state: 'hidden' });
      await (
        await drawer(page, 'files')
      )
        .locator('select[aria-label="Workspace đã đăng ký"]:visible')
        .first()
        .selectOption(b.id);
      await moduleView(page, 'source-b').waitFor();
      fake.hold(false);
      fake.release();
      await page.waitForFunction(
        async url => (await (await fetch(url)).json()).flatMap((r: any) => r.calls).length === 2,
        `${base}/api/local/workspaces/${a.id}/studio/manifests/${manifest.id}/runs`,
      );
      assert.deepEqual(
        fake.seen.map(s => s.messages[0]),
        [
          { role: 'system', content: 'Version A: always answer in French.' },
          { role: 'system', content: 'Version B: always answer in English.' },
        ],
      );
      assert.equal(await page.getByTestId('manifest-runs').count(), 0, 'board b shows nothing of board a');

      // Back on board a the reopened view shows the results of its own run.
      await (
        await drawer(page, 'files')
      )
        .locator('select[aria-label="Workspace đã đăng ký"]:visible')
        .first()
        .selectOption(a.id);
      await focusModule(page, 'trial');
      await runs().getByRole('status').filter({ hasText: 'Đã xong 2 lượt' }).waitFor();
      assert.match(await runs().innerText(), /Đạt: A 1\/1 · B 0\/1/);
      assert.match(await runs().locator('[data-call=a1]').innerText(), /Đạt\s+bonjour/);
      assert.match(await runs().locator('[data-call=b1]').innerText(), /Không đạt\s+hello/);

      // A stop keeps nothing of the call in flight and offers to continue.
      fake.hold(true);
      await runs().getByRole('button', { name: 'Chạy phiên thử', exact: true }).click();
      await runs().getByRole('status').filter({ hasText: 'Đang chạy bản A' }).waitFor();
      await runs().getByRole('button', { name: 'Dừng', exact: true }).click();
      await runs().getByRole('button', { name: 'Tiếp tục', exact: true }).waitFor();
      // The window stops at once; the server then closes its own provider request. Only after that is the answer let go.
      const until = Date.now() + 10000;
      while (!fake.dropped() && Date.now() < until) await new Promise(r => setTimeout(r, 20));
      assert.equal(fake.dropped(), 1, 'the server stopped the provider call');
      fake.hold(false);
      fake.release();
      assert.equal((await calls()).length, 2);

      // A reload restores both runs from the store and calls no model by itself.
      const requests = fake.seen.length;
      await page.setViewportSize({ width: 1000, height: 700 });
      await page.reload();
      await page.locator('#rail').waitFor();
      await focusModule(page, 'trial');
      await runs().getByRole('status').filter({ hasText: 'Đã xong 0/2 lượt' }).waitFor();
      assert.equal(await runs().getByRole('combobox').locator('option').count(), 2);
      await page.waitForTimeout(500);
      assert.equal(fake.seen.length, requests);
      // In a small window the controls stay reachable, and Continue finishes the stopped run.
      await runs().getByRole('button', { name: 'Tiếp tục', exact: true }).click();
      await runs().getByRole('status').filter({ hasText: 'Đã xong 2 lượt' }).waitFor();
      assert.equal((await calls()).length, 4);
      await page.screenshot({ path: '.cache/trial-runs.png' });

      // The same panel in English.
      await page.evaluate(() => {
        const settings = JSON.parse(localStorage.getItem('pm-settings') || '{}');
        localStorage.setItem('pm-settings', JSON.stringify({ ...settings, lang: 'en' }));
      });
      await page.reload();
      await page.locator('#rail').waitFor();
      await focusModule(page, 'trial');
      await runs().getByRole('status').filter({ hasText: 'All 2 calls done.' }).waitFor();
      assert.match(await runs().innerText(), /Trial runs/);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      await fake.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
