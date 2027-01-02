import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { fakeCli } from './fake-cli';

async function within(promise: Promise<void>) {
  let timer: ReturnType<typeof setTimeout>;
  try {
    await Promise.race([
      promise,
      new Promise<void>((_r, reject) => {
        timer = setTimeout(() => reject(new Error('fixture request did not arrive')), 10000);
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
function gate() {
  let release!: () => void;
  const promise = new Promise<void>(r => {
    release = r;
  });
  return { promise, release };
}

test(
  'remake M1 controller regression: real view unmount/remount preserves shared buffers, per-file prompt runs, comparison opinions and operation sessions',
  { timeout: 150000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-remake-session-')),
      root = path.join(directory, 'files'),
      bin = path.join(directory, 'bin');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'a.md'), 'Hello {{name}}. Keep every rule.');
    fs.writeFileSync(path.join(root, 'b.md'), 'Hello {{name}}. Keep some rules.');
    const beforePath = process.env.PATH;
    fakeCli(bin, 'claude', `console.log(JSON.stringify({is_error:false,result:'fixture behavior answer'}));`);
    process.env.PATH = `${bin}${path.delimiter}${beforePath}`;
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    let hold = '',
      started = gate(),
      finish = gate();
    const held: ReturnType<typeof gate>[] = [];
    const provider = http.createServer(async (req, res) => {
      let text = '';
      for await (const chunk of req) text += chunk;
      const body = JSON.parse(text),
        content = body.messages.at(-1).content;
      let sent: any;
      try {
        sent = JSON.parse(content);
      } catch {
        sent = null;
      }
      const kind = sent?.operation || 'prompt';
      if (kind === hold) {
        const current = finish;
        held.push(current);
        started.release();
        await current.promise;
      }
      const result =
        kind === 'meaning'
          ? {
              items: sent.source.differences.map((d: any) => ({
                id: d.id,
                meaning: 'same',
                explanation: 'retained comparison opinion',
                quote: '',
              })),
            }
          : kind === 'explain'
            ? { summary: 'retained operation result', details: [], uncertainties: [] }
            : kind === 'audit'
              ? {
                  findings: [
                    {
                      finding: 'retained section finding',
                      evidence: 'rule',
                      impact: 'fixture',
                      uncertainty: 'fixture only',
                    },
                  ],
                }
              : null;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          model: 'fixture-model',
          choices: [{ message: { content: result ? JSON.stringify(result) : 'retained prompt answer' } }],
          usage: { total_tokens: 9 },
        }),
      );
    });
    await new Promise<void>(r => provider.listen(0, '127.0.0.1', r));
    const { app, startServer } = await import('../server');
    const bundle = path.join(directory, 'harness.js');
    await build({
      entryPoints: ['tests/remake-session-harness.tsx'],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      outfile: bundle,
      define: { 'process.env.NODE_ENV': '"development"' },
      logLevel: 'silent',
    });
    const css = fs.readdirSync('dist/assets').find(n => n.endsWith('.css'))!;
    app.get('/__remake_session', (_req, res) =>
      res
        .type('html')
        .send(
          `<!doctype html><html lang="vi"><head><link rel="stylesheet" href="/assets/${css}"></head><body><div id="root"></div><script type="module" src="/__remake_session.js"></script></body></html>`,
        ),
    );
    app.get('/__remake_session.js', (_req, res) => res.type('js').sendFile(bundle));
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const post = async (route: string, body: unknown) => {
      const response = await fetch(base + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      assert.ok(response.ok, text);
      return JSON.parse(text);
    };
    const get = async (route: string) => (await fetch(base + route)).json();
    const block = (kind: string) => {
      hold = kind;
      started = gate();
      finish = gate();
      held.push(finish);
    };
    try {
      await post('/api/ai/state', {
        providers: {
          openai: {
            enabled: true,
            apiKey: 'fixture-only',
            baseUrl: `http://127.0.0.1:${(provider.address() as any).port}/v1`,
            defaultModel: 'fixture-model',
          },
        },
      });
      const ws: any = await post('/api/local/workspaces', { rootPath: root }),
        scanned: any = await post(`/api/local/workspaces/${ws.id}/scan`, {});
      const a = scanned.documents.find((d: any) => d.relativePath === 'a.md'),
        b = scanned.documents.find((d: any) => d.relativePath === 'b.md');
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => {
        if (m.type() === 'error' && /cannot update|maximum update|unmounted component/i.test(m.text()))
          errors.push(m.text());
      });
      const puts: string[] = [],
        firstDraftObserved = gate();
      page.on('request', r => {
        if (r.method() === 'PUT' && /\/documents\/[^/]+\/draft$/.test(r.url())) {
          puts.push(r.url());
          firstDraftObserved.release();
        }
      });
      await page.goto(base + '/__remake_session?controller=1');
      await page.waitForFunction(() => window.sessionHarness?.workspaces.length && !window.sessionHarness.busy);
      const open = async (id: string) => {
        await page.evaluate(id => window.sessionHarness.openDocument(id), id);
        await page.waitForFunction(id => window.sessionHarness.opened?.document.id === id, id);
      };
      const toggle = () => page.getByRole('button', { name: 'toggle views', exact: true }).click();
      const one = page.getByLabel('shared buffer one'),
        two = page.getByLabel('shared buffer two');
      await page.evaluate(() => {
        window.sessionHarness && localStorage.setItem('pm-compare-view', '"list"');
      });
      await open(a.id);
      await page.getByRole('button', { name: 'editor', exact: true }).click();
      await one.fill('draft A shared by every view');
      assert.equal(await two.inputValue(), 'draft A shared by every view');
      await toggle();
      await page.waitForFunction(() => !document.querySelector('[data-testid=views]'));
      for (let i = 0; i < 40 && !(await get(`/api/local/documents/${a.id}/draft`))?.content; i++)
        await new Promise(r => setTimeout(r, 50));
      assert.equal((await get(`/api/local/documents/${a.id}/draft`)).content, 'draft A shared by every view');
      await within(firstDraftObserved.promise);
      assert.equal(puts.length, 1);
      await toggle();
      assert.equal(await one.inputValue(), 'draft A shared by every view');
      await two.fill('newest A');
      await page.getByRole('button', { name: 'remount layout', exact: true }).click();
      assert.equal(await one.inputValue(), 'newest A');
      await page.evaluate(() => window.sessionHarness.flush());
      assert.equal(puts.length, 2);
      const mainEditor = page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true });
      await mainEditor.focus();
      await mainEditor.press('Home');
      await mainEditor.press('ArrowRight');
      await mainEditor.press('ArrowRight');
      for (let i = 0; i < 4; i++) await mainEditor.press('Shift+ArrowRight');
      await page.waitForFunction(id => window.sessionHarness.positionFor(id)?.start === 2, a.id);
      await page.getByRole('button', { name: 'remount layout', exact: true }).click();
      assert.deepEqual(
        await mainEditor.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]),
        [2, 6],
      );
      await open(b.id);
      await one.fill('unsaved B');
      await open(a.id);
      assert.equal(await two.inputValue(), 'newest A');
      assert.equal((await get(`/api/local/documents/${b.id}/draft`)).content, 'unsaved B');
      await page.evaluate(() => window.sessionHarness.saveFile());
      assert.equal(fs.readFileSync(path.join(root, 'a.md'), 'utf8'), 'newest A');
      await open(b.id);
      await one.fill('retained conflicting B');
      fs.writeFileSync(path.join(root, 'b.md'), 'external B must survive');
      await page.evaluate(() => window.sessionHarness.saveFile());
      assert.equal(fs.readFileSync(path.join(root, 'b.md'), 'utf8'), 'external B must survive');
      await toggle();
      await toggle();
      assert.equal(await two.inputValue(), 'retained conflicting B');

      // A response belongs to its operation owner even while its entire presentation is unmounted.
      await page.getByRole('button', { name: 'operation', exact: true }).click();
      await page.evaluate(() => {
        const o = window.sessionHarness.operationModel;
        o.setChosen('ai');
        o.setPasted('A pasted source for the fixture.');
      });
      await page.waitForFunction(() => window.sessionHarness.operationModel.pasted.length > 0);
      await page.evaluate(() => window.sessionHarness.operationModel.keepPasted());
      await page.waitForFunction(
        () =>
          window.sessionHarness.operationModel.selections.length === 1 &&
          !!window.sessionHarness.operationModel.provider,
      );
      block('explain');
      await page.evaluate(() => {
        void window.sessionHarness.operationModel.run();
      });
      await within(started.promise);
      await toggle();
      finish.release();
      hold = '';
      await page
        .waitForFunction(() => window.sessionHarness.operationModel.response?.result?.operation === 'explain')
        .catch(async error => {
          const state = await page.evaluate(() => {
            const o = window.sessionHarness.operationModel;
            return {
              response: o.response,
              error: o.error,
              busy: o.busy,
              provider: o.provider,
              model: o.model,
              selections: o.selections,
              workspace: window.sessionHarness.active,
            };
          });
          throw new Error(`${error.message} ${JSON.stringify(state)}`);
        });
      await toggle();
      assert.match(await page.getByTestId('operation-output').innerText(), /retained operation result/);
      await page.getByRole('button', { name: 'remount layout', exact: true }).click();
      assert.match(await page.getByTestId('operation-output').innerText(), /retained operation result/);
      // Closing only the canvas node keeps its owner and the in-flight call alive too.
      block('explain');
      await page.evaluate(() => {
        void window.sessionHarness.operationModel.run();
      });
      await within(started.promise);
      await page.getByTestId('audit-surface').getByRole('button', { name: 'Đóng vùng Kiểm tra', exact: true }).click();
      assert.equal(await page.getByTestId('audit-surface').count(), 0);
      finish.release();
      hold = '';
      await page.waitForFunction(() => window.sessionHarness.operationModel.response?.result?.operation === 'explain');
      await page.getByRole('button', { name: 'operation', exact: true }).click();
      await page.getByTestId('operation-output').waitFor();
      assert.match(await page.getByTestId('operation-output').innerText(), /retained operation result/);
      block('explain');
      await page.evaluate(() => {
        void window.sessionHarness.operationModel.run();
      });
      await within(started.promise);
      await toggle();
      await page.evaluate(() =>
        window.sessionHarness.operationModel.setUserRequest('new request invalidates the old response'),
      );
      finish.release();
      hold = '';
      await page.waitForTimeout(250);
      assert.equal(await page.evaluate(() => window.sessionHarness.operationModel.response), null);
      await toggle();

      // Long-prompt checking uses the same owner while its view is detached, including all later parts.
      await page.evaluate(() => {
        const o = window.sessionHarness.operationModel;
        o.setSelections([]);
        o.setPasted('A long rule for audit.\n'.repeat(1400));
      });
      await page.waitForFunction(() => window.sessionHarness.operationModel.pasted.length > 12000);
      await page.evaluate(() => window.sessionHarness.operationModel.keepPasted());
      await page.waitForFunction(() => window.sessionHarness.sectionModel.parts.length > 1);
      const parts = await page.evaluate(() => window.sessionHarness.sectionModel.parts.length);
      block('audit');
      await page.evaluate(() => {
        void window.sessionHarness.sectionModel.run();
      });
      await within(started.promise);
      await toggle();
      finish.release();
      hold = '';
      await page
        .waitForFunction(
          () =>
            window.sessionHarness.sectionModel.finished === window.sessionHarness.sectionModel.parts.length &&
            window.sessionHarness.sectionModel.at < 0,
        )
        .catch(async error => {
          throw new Error(
            `${error.message} ${JSON.stringify(
              await page.evaluate(() => {
                const s = window.sessionHarness.sectionModel;
                return {
                  finished: s.finished,
                  at: s.at,
                  stale: s.stale,
                  outcomes: s.parts.map((_, i) => s.current(i)),
                };
              }),
            )}`,
          );
        });
      await toggle();
      assert.match(await page.getByTestId('parts-progress').innerText(), new RegExp(`${parts}/${parts} phần`));

      // Answers that could not be written to localStorage still survive a view remount in the current session.
      await page.evaluate(() => {
        window.sessionHarness.operationModel.setChosen('hand');
        const original = Storage.prototype.setItem;
        (window as any).restoreFixtureStorage = () => {
          Storage.prototype.setItem = original;
        };
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith('manual-check-')) throw new Error('fixture storage full');
          return original.call(this, key, value);
        };
      });
      const fine = page.getByRole('button', { name: 'Ổn', exact: true }).first();
      await fine.click();
      await page.getByRole('status').filter({ hasText: 'Không lưu được kết quả' }).waitFor();
      await toggle();
      await toggle();
      assert.equal(await fine.getAttribute('aria-pressed'), 'true');
      await page.evaluate(() => (window as any).restoreFixtureStorage());

      // Late prompt answers update only their own document, with independently retained model settings.
      await open(a.id);
      await page.getByRole('button', { name: 'editor', exact: true }).click();
      await page.evaluate(() => {
        const p = window.sessionHarness.promptModel;
        p.setPick('run');
        p.setProvider('openai');
        p.setModel('fixture-model');
      });
      await page.waitForFunction(() => window.sessionHarness.promptModel.pane === 'run');
      block('prompt');
      await page.evaluate(() => {
        void window.sessionHarness.promptModel.run('A');
      });
      await within(started.promise);
      await toggle();
      await open(b.id);
      await page.evaluate(() => window.sessionHarness.promptModel.setModel('independent-b-model'));
      finish.release();
      hold = '';
      await page.waitForFunction(
        id => JSON.parse(localStorage.getItem(`prompt-work-${id}`) || '{}').A?.text === 'retained prompt answer',
        a.id,
      );
      assert.equal(await page.evaluate(() => window.sessionHarness.promptModel.model), 'independent-b-model');
      assert.equal(await page.evaluate(() => window.sessionHarness.promptModel.work.A.text), '');
      await open(a.id);
      assert.equal(await page.evaluate(() => window.sessionHarness.promptModel.model), 'fixture-model');
      assert.equal(await page.evaluate(() => window.sessionHarness.promptModel.work.A.text), 'retained prompt answer');
      await toggle();

      // Comparison input, result, chosen agent and completed opinions survive a real view remount.
      await page.getByRole('button', { name: 'compare', exact: true }).click();
      await page.evaluate(
        ({ a, b }) =>
          window.sessionHarness.setComparison(c => ({
            ...c,
            candidates: [a, b],
            left: { documentId: a, revisionId: '', text: '' },
            right: { documentId: b, revisionId: '', text: '' },
            run: c.run + 1,
          })),
        { a: a.id, b: b.id },
      );
      await page.waitForFunction(
        () => !!window.sessionHarness.comparisonModel.result && window.sessionHarness.reviewModel.shown.length > 0,
      );
      await page.evaluate(() => {
        const r = window.sessionHarness.reviewModel;
        r.setView('list');
        r.choose({ provider: 'openai', model: 'fixture-model', label: 'fixture', perCall: 20 });
      });
      await page.waitForFunction(() => !!window.sessionHarness.reviewModel.choice);
      block('meaning');
      await page.evaluate(() => {
        void window.sessionHarness.reviewModel.ask();
      });
      await within(started.promise);
      await toggle();
      finish.release();
      hold = '';
      await page.waitForFunction(() => Object.keys(window.sessionHarness.reviewModel.answers).length > 0);
      const opinions = await page.evaluate(() => Object.keys(window.sessionHarness.reviewModel.answers).length);
      await page.evaluate(() =>
        localStorage.setItem(
          'prompt-manager-agent',
          JSON.stringify({ family: 'chatgpt', route: 'api', model: 'a different global preference', custom: true }),
        ),
      );
      await toggle();
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => Object.keys(window.sessionHarness.reviewModel.answers).length), opinions);
      assert.equal(await page.evaluate(() => window.sessionHarness.reviewModel.choice?.model), 'fixture-model');
      assert.match(
        await page.getByRole('region', { name: 'Kết quả so sánh', exact: true }).innerText(),
        /retained comparison opinion/,
      );

      // The inherited CLI behavior loop also continues while its view is gone; all calls use a fake local CLI.
      await page.evaluate(() => {
        const b = window.sessionHarness.behaviorModel;
        b.setSet({
          name: 'fixture',
          path: 'fixture.tests.md',
          tests: [{ title: 'Fixture', task: 'Answer.', must: ['fixture'], never: [] }],
          problems: [],
        });
        b.setChoice({ provider: 'claude-cli', model: 'default', label: 'fixture CLI', perCall: 20 });
        b.setSample('-');
        b.setAttempts(1);
      });
      const calling = gate(),
        releaseCall = gate();
      held.push(releaseCall);
      await page.route('**/api/local/behavior/runs/*/calls', async route => {
        calling.release();
        await releaseCall.promise;
        await route.continue();
      });
      await page.evaluate(() => {
        void window.sessionHarness.behaviorModel.start();
      });
      await within(calling.promise);
      await toggle();
      releaseCall.release();
      await page.waitForFunction(
        () =>
          window.sessionHarness.behaviorModel.runs[0]?.calls.length === 2 && !window.sessionHarness.behaviorModel.busy,
      );
      await toggle();
      assert.equal(
        await page.evaluate(() =>
          window.sessionHarness.behaviorModel.runs[0].calls.every(c => c.answer === 'fixture behavior answer'),
        ),
        true,
      );
      assert.deepEqual(errors, []);
    } finally {
      held.forEach(g => g.release());
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      await new Promise<void>(r => provider.close(() => r()));
      process.env.PATH = beforePath;
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
