import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { comparisonCorpus, basicComparisonFlow } from './m12-workflow';

test('M1.2 browser: filter/candidates/pairs/sources, real wheel scroll, navigation, async races, stale and draft isolation', { timeout: 120000 }, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m12-ui-'));
  const root = path.join(directory, 'corpus'); comparisonCorpus(root);
  process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'legacy.json');
  process.env.PROMPT_MANAGER_NO_LISTEN = '1'; process.env.NODE_ENV = 'production'; delete process.env.GEMINI_API_KEY;
  const { startServer } = await import('../server'); const server = await startServer({ port: 0 });
  const browser = await chromium.launch({ headless: true, channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  try {
    const base = `http://127.0.0.1:${(server.address() as any).port}`;
    await page.goto(base); await page.getByLabel('Đường dẫn workspace').fill(root);
    await page.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
    const { comparison, a, b, aid, bid, filter } = await basicComparisonFlow(page);
    const sourceA = comparison.getByLabel('Nguồn A'), sourceB = comparison.getByLabel('Nguồn B');
    const compare = () => comparison.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
    await sourceA.locator('option').nth(1).waitFor({ state: 'attached' });
    const revisionB = await sourceA.locator('option').nth(1).getAttribute('value');
    await sourceA.selectOption(revisionB!);
    await comparison.getByRole('button', { name: 'Đổi A/B', exact: true }).click();
    assert.equal(await b.inputValue(), bid); assert.equal(await sourceB.inputValue(), revisionB);
    assert.equal(await a.inputValue(), aid); assert.equal(await sourceA.inputValue(), '');
    await compare(); await comparison.getByTestId('physical-diff').waitFor();
    assert.match(await comparison.getByTestId('comparison-provenance').innerText(), new RegExp(revisionB!));
    await sourceA.selectOption({ index: 1 }); await compare(); await comparison.getByTestId('physical-diff').waitFor();
    assert.doesNotMatch(await comparison.getByTestId('comparison-provenance').innerText(), /CURRENT/);
    await sourceB.selectOption(''); await compare(); await comparison.getByTestId('physical-diff').waitFor();
    assert.match(await comparison.getByTestId('comparison-provenance').innerText(), /B: .*CURRENT/);

    // Candidate controls do not open an editor. Opening/editing a file must not alter the pair.
    assert.equal(await page.getByLabel('Nội dung tài liệu', { exact: true }).count(), 0);
    await page.getByRole('button', { name: /FTH_CI_v3.3.md markdown/ }).click();
    const editor = page.getByLabel('Nội dung tài liệu', { exact: true }); await editor.fill('UNSAVED DRAFT');
    await sourceA.selectOption(''); await compare(); await comparison.getByTestId('physical-diff').waitFor();
    assert.equal(await editor.inputValue(), 'UNSAVED DRAFT');
    assert.doesNotMatch(await comparison.getByTestId('physical-diff').innerText(), /UNSAVED DRAFT/);
    assert.equal(fs.readFileSync(path.join(root, 'FTH_CI_v3.3.md'), 'utf8').startsWith('line 000'), true);
    const cid = await a.locator('option').filter({ hasText: /ci_rules.yaml/ }).getAttribute('value');
    await b.selectOption(cid!); assert.equal(await sourceB.inputValue(), '');
    assert.equal(await editor.inputValue(), 'UNSAVED DRAFT');

    // Hold an actual API response; a later pair/result must survive its arrival.
    let release!: () => void, intercepted!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { intercepted = resolve; });
    let first = true;
    await page.route('**/api/local/diff', async route => {
      if (!first) return route.continue(); first = false;
      const response = await route.fetch(); intercepted(); await gate; await route.fulfill({ response });
    });
    await compare(); await started;
    await b.selectOption(aid); await compare(); await comparison.getByText('Không có thay đổi', { exact: true }).first().waitFor();
    release(); await page.unrouteAll({ behavior: 'wait' });
    assert.equal(await b.inputValue(), aid);
    assert.equal(await comparison.getByTestId('diff-old-pane').locator('[data-change]').count(), 0);

    // External edit observed by scan invalidates CURRENT, not the editor draft.
    fs.writeFileSync(path.join(root, 'FTH_CI_v3.3.md'), 'external current');
    await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
    await comparison.getByRole('status').filter({ hasText: 'CURRENT đã thay đổi' }).waitFor();
    assert.equal(await comparison.getByTestId('physical-diff').count(), 0);
    assert.equal(await editor.inputValue(), 'UNSAVED DRAFT');
    await compare(); await comparison.getByTestId('physical-diff').waitFor();
    assert.match(await comparison.getByTestId('physical-diff').innerText(), /external current/);
    fs.unlinkSync(path.join(root, 'FTH_CI_v3.3.md'));
    await page.getByRole('button', { name: 'Quét lại', exact: true }).click();
    await comparison.getByRole('status').waitFor(); await compare(); await comparison.getByRole('alert').waitFor();
    assert.equal(await comparison.getByTestId('physical-diff').count(), 0);
    await sourceA.selectOption({ index: 1 }); await sourceB.selectOption({ index: 1 });
    await compare(); await comparison.getByTestId('physical-diff').waitFor();
    assert.match(await comparison.getByTestId('physical-diff').innerText(), /line 000/);

    // Non-active removal preserves pair; active removal clears each affected side.
    await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).uncheck();
    assert.equal(await a.inputValue(), aid); assert.equal(await b.inputValue(), aid);
    await b.selectOption(bid);
    await page.getByLabel('Chọn so sánh FTH_CI_v3.3.md', { exact: true }).uncheck();
    assert.equal(await a.inputValue(), ''); assert.equal(await b.inputValue(), bid);
    await page.getByLabel('Chọn so sánh FTH_CI_v3.4.md', { exact: true }).uncheck();
    assert.equal(await b.inputValue(), '');
    assert.equal(await comparison.getByRole('button', { name: 'So sánh A/B', exact: true }).isDisabled(), true);
    await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).check();
    const other = path.join(directory, 'other'); fs.mkdirSync(other);
    await page.getByLabel('Đường dẫn workspace').fill(other);
    await page.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
    await comparison.getByText('Đã chọn 0').waitFor(); // Registration is asynchronous.
    assert.equal(await a.inputValue(), ''); assert.equal(await b.inputValue(), '');
    assert.match(await comparison.innerText(), /Đã chọn 0/); assert.equal(await filter.inputValue(), '');
    // Selecting the previous registered workspace also resets comparison state.
    const workspaces = await (await fetch(base + '/api/local/workspaces')).json() as any;
    await page.getByLabel('Workspace đã đăng ký').selectOption(workspaces.workspaces.find((w: any) => w.rootPath === fs.realpathSync(root)).id);
    assert.match(await comparison.innerText(), /Đã chọn 0/);
    await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).check();
    await page.reload();
    await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).waitFor();
    assert.match(await comparison.innerText(), /Đã chọn 0/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close(); await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
