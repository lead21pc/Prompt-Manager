import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { comparisonCorpus, basicComparisonFlow } from './m12-workflow';
import { addFolder, classicCompare, goTab } from './ui-helpers';

test(
  'M1.2 browser: filter/candidates/pairs/sources, real wheel scroll, navigation, async races, stale and draft isolation',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m12-ui-'));
    const root = path.join(directory, 'corpus');
    comparisonCorpus(root);
    process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'legacy.json');
    process.env.PROMPT_MANAGER_NO_LISTEN = '1';
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server');
    const server = await startServer({ port: 0 });
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await classicCompare(page.context());
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      await page.goto(base);
      await addFolder(page, root);
      const { comparison, a, b, aid, bid, filter } = await basicComparisonFlow(page);
      const sourceA = comparison.getByLabel('Nguồn A'),
        sourceB = comparison.getByLabel('Nguồn B');
      const compare = () => comparison.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
      await sourceA.locator('option').nth(1).waitFor({ state: 'attached' });
      const revisionB = await sourceA.locator('option').nth(1).getAttribute('value');
      await sourceA.selectOption(revisionB!);
      await comparison.getByRole('button', { name: 'Đổi A/B', exact: true }).click();
      assert.equal(await b.inputValue(), bid);
      assert.equal(await sourceB.inputValue(), revisionB);
      assert.equal(await a.inputValue(), aid);
      assert.equal(await sourceA.inputValue(), '');
      await compare();
      await comparison.getByTestId('physical-diff').waitFor();
      assert.match(await comparison.getByTestId('comparison-provenance').innerText(), new RegExp(revisionB!));
      await sourceA.selectOption({ index: 1 });
      await compare();
      await comparison.getByTestId('physical-diff').waitFor();
      assert.doesNotMatch(await comparison.getByTestId('comparison-provenance').innerText(), /CURRENT/);
      await sourceB.selectOption('');
      await compare();
      await comparison.getByTestId('physical-diff').waitFor();
      assert.match(await comparison.getByTestId('diff-new-head').innerText(), /CURRENT/);
      assert.doesNotMatch(await comparison.getByTestId('diff-old-head').innerText(), /CURRENT/);

      // Candidate controls do not open an editor. Opening/editing a file must not alter the pair.
      assert.equal(await page.getByLabel('Nội dung tài liệu', { exact: true }).count(), 0);
      await goTab(page, 'edit');
      await page.getByRole('button', { name: /FTH_CI_v3.3.md markdown/ }).click();
      const editor = page.getByLabel('Nội dung tài liệu', { exact: true });
      await editor.fill('UNSAVED DRAFT');
      await goTab(page, 'diff');
      await sourceA.selectOption('');
      await compare();
      await comparison.getByTestId('physical-diff').waitFor();
      assert.equal(await editor.inputValue(), 'UNSAVED DRAFT');
      assert.doesNotMatch(await comparison.getByTestId('physical-diff').innerText(), /UNSAVED DRAFT/);
      assert.equal(fs.readFileSync(path.join(root, 'FTH_CI_v3.3.md'), 'utf8').startsWith('line 000'), true);
      const cid = await a
        .locator('option')
        .filter({ hasText: /ci_rules.yaml/ })
        .getAttribute('value');
      await b.selectOption(cid!);
      assert.equal(await sourceB.inputValue(), '');
      assert.equal(await editor.inputValue(), 'UNSAVED DRAFT');

      // Hold an actual API response; a later pair/result must survive its arrival.
      let release!: () => void, intercepted!: () => void;
      const gate = new Promise<void>(resolve => {
        release = resolve;
      });
      const started = new Promise<void>(resolve => {
        intercepted = resolve;
      });
      let first = true;
      await page.route('**/api/local/diff', async route => {
        if (!first) return route.continue();
        first = false;
        const response = await route.fetch();
        intercepted();
        await gate;
        await route.fulfill({ response });
      });
      await compare();
      await started;
      await b.selectOption(aid);
      await compare();
      await comparison.getByText('Không có thay đổi', { exact: true }).first().waitFor();
      release();
      await page.unrouteAll({ behavior: 'wait' });
      assert.equal(await b.inputValue(), aid);
      assert.equal(await comparison.getByTestId('diff-old-pane').locator('[data-change]').count(), 0);

      // External edit observed by scan invalidates CURRENT, not the editor draft.
      fs.writeFileSync(path.join(root, 'FTH_CI_v3.3.md'), 'external current');
      await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
      await comparison.getByRole('status').filter({ hasText: 'CURRENT đã thay đổi' }).waitFor();
      assert.equal(await comparison.getByTestId('physical-diff').count(), 0);
      assert.equal(await editor.inputValue(), 'UNSAVED DRAFT');
      await compare();
      await comparison.getByTestId('physical-diff').waitFor();
      assert.match(await comparison.getByTestId('physical-diff').innerText(), /external current/);
      fs.unlinkSync(path.join(root, 'FTH_CI_v3.3.md'));
      await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
      await comparison.getByRole('status').waitFor();
      await compare();
      await comparison.getByRole('alert').waitFor();
      assert.equal(await comparison.getByTestId('physical-diff').count(), 0);
      await sourceA.selectOption({ index: 1 });
      await sourceB.selectOption({ index: 1 });
      await compare();
      await comparison.getByTestId('physical-diff').waitFor();
      assert.match(await comparison.getByTestId('physical-diff').innerText(), /line 000/);

      // Non-active removal preserves pair; active removal clears each affected side.
      await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).uncheck();
      assert.equal(await a.inputValue(), aid);
      assert.equal(await b.inputValue(), aid);
      await b.selectOption(bid);
      await page.getByLabel('Chọn so sánh FTH_CI_v3.3.md', { exact: true }).uncheck();
      assert.equal(await a.inputValue(), '');
      assert.equal(await b.inputValue(), bid);
      await page.getByLabel('Chọn so sánh FTH_CI_v3.4.md', { exact: true }).uncheck();
      assert.equal(await b.inputValue(), '');
      assert.equal(await comparison.getByRole('button', { name: 'So sánh A/B', exact: true }).isDisabled(), true);
      await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).check();
      const other = path.join(directory, 'other');
      fs.mkdirSync(other);
      fs.writeFileSync(path.join(other, 'project.md'), 'other folder');
      const notes = page.getByLabel('Chọn so sánh notes.txt', { exact: true });
      await notes.check();
      const pair = [await a.inputValue(), await b.inputValue()],
        active = ((await (await fetch(base + '/api/local/workspaces')).json()) as any).activeWorkspaceId;
      await comparison.getByTestId('physical-diff').waitFor();
      await filter.fill('t');
      // Adding, closing and reopening a folder leaves the pair, the result, the filter and the folder being written in alone.
      const still = async () => {
        assert.deepEqual([await a.inputValue(), await b.inputValue()], pair);
        assert.equal(await comparison.getByTestId('physical-diff').isVisible(), true);
        assert.equal(await filter.inputValue(), 't');
      };
      await addFolder(page, other);
      const added = page.getByRole('group', { name: 'other', exact: true });
      await added.getByRole('checkbox', { name: /project.md/ }).waitFor();
      await still();
      await added.getByRole('button', { name: 'Đóng thư mục other', exact: true }).click();
      await added.waitFor({ state: 'detached' });
      await still();
      await page.getByRole('button', { name: 'Đóng thư mục corpus', exact: true }).click();
      await page.getByRole('group', { name: 'corpus', exact: true }).waitFor({ state: 'detached' });
      await still();
      for (const root of await page
        .getByLabel('Workspace đã đăng ký')
        .locator('option')
        .evaluateAll(options => options.map(o => (o as HTMLOptionElement).value).filter(Boolean)))
        await page.getByLabel('Workspace đã đăng ký').selectOption(root);
      await added.waitFor();
      await still();
      assert.equal(((await (await fetch(base + '/api/local/workspaces')).json()) as any).activeWorkspaceId, active);
      await page.reload();
      await goTab(page, 'diff');
      await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).waitFor();
      assert.match(await comparison.innerText(), /Đã chọn 0/);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      fs.rmSync(directory, { recursive: true, force: true });
    }
  },
);
