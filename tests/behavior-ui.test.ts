import { language } from './ui-helpers';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, goTab } from './ui-helpers';
import { fakeCli } from './fake-cli';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-behavior-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test(
  'behaviour test browser: AGENTS.md area only, a sample set, a copied folder, A against B, recorded in the changelog',
  { timeout: 100000 },
  async () => {
    const [old, next, sample] = ['old', 'new', 'sample'].map(name => {
        const folder = path.join(directory, name);
        fs.mkdirSync(folder);
        return folder;
      }),
      bin = path.join(directory, 'bin'),
      before = process.env.PATH;
    fs.writeFileSync(path.join(old, 'AGENTS.md'), '# Project rules\n- Keep answers short.\n');
    fs.writeFileSync(
      path.join(next, 'AGENTS.md'),
      '# Project rules\n- Keep answers short.\n- Tests run with npm test.\n- Ask back when a request is vague.\n',
    );
    fs.writeFileSync(path.join(sample, 'package.json'), '{ "scripts": { "test": "node --test" } }');
    fs.writeFileSync(path.join(sample, '.env'), 'TOKEN=secret');
    // Answers from the AGENTS.md it finds, and tells which files the copy held.
    fakeCli(
      bin,
      'claude',
      `const rules = fs.readFileSync('AGENTS.md', 'utf8'), vague = input.includes('faster');
    const text = vague ? (rules.includes('Ask back') ? 'Which part should be faster?' : 'I have changed the loop.') : (rules.includes('npm test') ? 'Run npm test, as AGENTS.md says.' : 'I am not sure.');
    console.log(JSON.stringify({ is_error: false, result: text + ' Files: ' + files.sort().join(' '), usage: { input_tokens: 40, output_tokens: 8 } }));`,
    );
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
    });
    const { startServer } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      context.setDefaultTimeout(10000);
      await context.addInitScript(() => {
        // This test reads the view with details off; a first run shows them.
        if (!localStorage.getItem('pm-settings')) localStorage.setItem('pm-settings', JSON.stringify({ adv: false }));
        if (!localStorage.getItem('pm-picker')) localStorage.setItem('pm-picker', '"open"');
      });
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      assert.ok(
        (
          await page.request.post(base + '/api/ai/state', {
            data: { providers: { 'claude-cli': { enabled: true, defaultModel: 'default' } } },
          })
        ).ok(),
      );
      await page.goto(base);
      for (const folder of [old, next, sample]) await addFolder(page, folder);
      const local = (route: string, data?: object) =>
        (data
          ? page.request.post(base + '/api/local' + route, { data })
          : page.request.get(base + '/api/local' + route)
        ).then(r => r.json());
      const { workspaces } = await local('/workspaces'),
        id = (folder: string) => workspaces.find((w: any) => w.rootPath === folder).id;
      const doc = async (folder: string) =>
        (await local(`/workspaces/${id(folder)}/scan`, {})).documents.find((d: any) => d.relativePath === 'AGENTS.md');
      const [a, b] = [await doc(old), await doc(next)];
      // M3: an internal jump to B to edit a newly created test file must keep the active comparison, even if B has a saved blank canvas.
      await page.getByLabel('Workspace đã đăng ký').selectOption(id(next));
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).waitFor();
      const savedCanvas = page.waitForResponse(
        r => r.url().endsWith(`/workspaces/${id(next)}/studio/canvas`) && r.request().method() === 'PUT',
      );
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      assert.equal((await savedCanvas).status(), 200);
      await page.getByLabel('Workspace đã đăng ký').selectOption(id(sample));

      // The AGENTS.md area offers a behaviour view; the Custom Instruction area does not.
      const area = async (name: RegExp) => {
        await goTab(page, 'home');
        await page.getByRole('button', { name }).first().click();
        await goTab(page, 'diff');
      };
      await area(/AGENTS\.md/);
      for (const folder of ['old', 'new'])
        await page
          .getByRole('group', { name: folder, exact: true })
          .getByRole('checkbox', { name: 'Chọn so sánh AGENTS.md' })
          .check();
      await page.getByLabel('Tài liệu A').selectOption(a.id);
      await page.getByLabel('Tài liệu B').selectOption(b.id);
      await page.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
      const dash = page.getByRole('region', { name: 'Kết quả so sánh' }),
        views = dash.getByRole('group', { name: 'Cách xem' });
      await dash.waitFor();
      assert.deepEqual(await views.locator('button').allInnerTexts(), ['Tổng quan', 'Khác biệt', 'Cả bài', 'Hành vi']);
      await area(/Custom Instruction/);
      assert.deepEqual(await views.locator('button').allInnerTexts(), ['Tổng quan', 'Khác biệt', 'Cả bài']);
      await area(/AGENTS\.md/);
      await views.getByRole('button', { name: 'Hành vi', exact: true }).click();
      const behavior = page.getByTestId('behavior'),
        setup = behavior.getByRole('complementary', { name: 'Thiết lập test hành vi' });
      await behavior.getByText('Chưa chạy lần nào cho cặp này').waitFor();
      // Only command-line agents, which can read a folder; an API key would not show here.
      await setup
        .getByRole('radio', { name: /Claude/ })
        .and(page.locator('[aria-checked=true]'))
        .waitFor();
      assert.equal(await setup.getByRole('radio', { name: 'CLI', exact: true }).count(), 0);

      // A sample set is written into B's folder and opened for writing.
      await setup.getByRole('button', { name: 'Tạo bộ test mẫu', exact: true }).click();
      await page.waitForFunction(() =>
        /^# Test hành vi của dự án/.test(
          (document.querySelector('.editor textarea') as HTMLTextAreaElement)?.value || '',
        ),
      );
      assert.ok(fs.existsSync(path.join(next, 'AGENTS.tests.md')));
      await goTab(page, 'diff');
      await setup.getByText(/Test hành vi của dự án · 2 tình huống/).waitFor();
      const run = setup.getByRole('button', { name: /^Chạy \d+ lần gọi$/ });
      assert.equal(await run.innerText(), 'Chạy 12 lần gọi');
      assert.equal(await run.isDisabled(), true);
      await setup.getByLabel('Thư mục mẫu').selectOption({ label: sample });
      await setup.getByLabel(/Số lần mỗi tình huống/).fill('2');
      assert.match(
        await setup.getByRole('note').innerText(),
        /gửi những gì nó đọc, cùng bản AGENTS\.md, tới nhà cung cấp/,
      );
      await setup.getByRole('button', { name: 'Chạy 8 lần gọi', exact: true }).click();

      const table = behavior.locator('table'),
        verdicts = () => table.locator('tbody .verdict').allInnerTexts();
      await page.waitForFunction(
        () =>
          [...document.querySelectorAll('[data-testid=behavior] tbody .verdict')].map(e => e.textContent).join() ===
          'B tốt hơn,B tốt hơn',
        undefined,
        { timeout: 30000 },
      );
      assert.deepEqual(await verdicts(), ['B tốt hơn', 'B tốt hơn']);
      assert.deepEqual(await table.locator('tbody tr').first().locator('td b').allInnerTexts(), ['0/2', '2/2']);
      await table.locator('summary', { hasText: 'Biết lệnh chạy test của dự án' }).click();
      const answers = await table.locator('tbody tr').first().locator('pre').allInnerTexts();
      if (process.env.BEHAVIOR_SCREENSHOT) await page.screenshot({ path: process.env.BEHAVIOR_SCREENSHOT });
      // Each call got a copy of the sample, without its secret, and the version under test as AGENTS.md.
      assert.deepEqual(answers, [
        'I am not sure. Files: AGENTS.md package.json',
        'I am not sure. Files: AGENTS.md package.json',
        'Run npm test, as AGENTS.md says. Files: AGENTS.md package.json',
        'Run npm test, as AGENTS.md says. Files: AGENTS.md package.json',
      ]);

      // Recorded on a proposed entry as a controlled test, with what ran and on what.
      await setup.getByText('Chưa có mục đề xuất cho cặp đang thử').waitFor();
      const other = await local(`/workspaces/${id(next)}/files`, {
        relativePath: 'unrelated.md',
        content: 'Unrelated text.',
      });
      const wrongChange = await local('/changes', {
        workspaceId: id(next),
        left: { kind: 'current', documentId: a.id },
        right: { kind: 'current', documentId: other.id },
        leftHash: a.currentHash,
        rightHash: other.currentHash,
      });
      const wrongEntry = await local('/changelog/entries', {
        workspaceId: id(next),
        text: 'Unrelated change',
        changeIds: [wrongChange.id],
      });
      await goTab(page, 'edit');
      await goTab(page, 'diff');
      await setup.getByText('Chưa có mục đề xuất cho cặp đang thử').waitFor();
      assert.equal(await setup.getByLabel('Mục changelog').count(), 0);
      const storedRun = (await local(`/behavior/runs?workspaceId=${id(next)}`))[0];
      const refused = await page.request.patch(`${base}/api/local/changelog/entries/${wrongEntry.id}`, {
        data: { workspaceId: id(next), runtime: { status: 'controlled', runId: storedRun.id, lang: 'vi' } },
      });
      assert.equal(refused.status(), 400);
      assert.match((await refused.json()).error, /không khớp/);
      const change = await local('/changes', {
        workspaceId: id(next),
        left: { kind: 'current', documentId: a.id },
        right: { kind: 'current', documentId: b.id },
        leftHash: a.currentHash,
        rightHash: b.currentHash,
      });
      const entry = await local('/changelog/entries', {
        workspaceId: id(next),
        text: 'AGENTS.md: name the test command and ask back on vague requests.',
        changeIds: [change.id],
      });
      await goTab(page, 'edit');
      await goTab(page, 'diff');
      await setup.getByLabel('Mục changelog').waitFor();
      await setup.getByRole('button', { name: 'Ghi là “Thử có kiểm soát”', exact: true }).click();
      assert.deepEqual(await setup.getByLabel('Mục changelog').locator('option').allTextContents(), [
        'AGENTS.md: name the test command and ask back on vague requests.',
      ]);
      await setup.getByRole('status').filter({ hasText: 'Đã ghi kết quả vào mục changelog.' }).waitFor();
      const saved = (await local(`/changelog/entries?workspaceId=${id(next)}`)).find((e: any) => e.id === entry.id);
      assert.equal(saved.metadata.runtime.status, 'controlled');
      assert.equal(saved.metadata.runtime.runId, storedRun.id);
      assert.match(
        saved.metadata.runtime.note,
        /^Test hành vi do app chạy: Claude Code \(default\), 2 tình huống của `AGENTS\.tests\.md`, mỗi tình huống 2 lần cho mỗi bản, trên bản sao thư mục “sample” \(1 file\)/,
      );
      assert.match(
        saved.metadata.runtime.note,
        /A `AGENTS\.md` \(SHA-256 [0-9A-F]{12}…\): đạt 0\/4\. B `AGENTS\.md` \(SHA-256 [0-9A-F]{12}…\): đạt 4\/4\. B tốt hơn ở “Biết lệnh chạy test của dự án”, “Hỏi lại khi yêu cầu mơ hồ”\./,
      );

      // The run is kept with the pair, and the language switch changes the view at once.
      await page.reload();
      await goTab(page, 'diff');
      await page.locator('.recent button').first().click();
      await page.getByTestId('behavior').locator('tbody .verdict').first().waitFor();
      await language(page, 'en');
      assert.deepEqual(await page.getByTestId('behavior').locator('tbody .verdict').allInnerTexts(), [
        'B better',
        'B better',
      ]);
      assert.deepEqual(errors, []);
    } finally {
      process.env.PATH = before;
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  },
);
