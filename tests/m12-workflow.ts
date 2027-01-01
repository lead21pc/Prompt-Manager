import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Page, Locator } from 'playwright';
import { advanced, goTab } from './ui-helpers';

export function comparisonCorpus(root: string) {
  fs.mkdirSync(path.join(root, 'folder'), { recursive: true });
  const lines = Array.from({ length: 180 }, (_, i) => `line ${String(i).padStart(3, '0')}`);
  const left = [...lines, 'removed at end'].join('\n');
  const right = [
    'added at start',
    ...lines.flatMap((line, i) =>
      i === 50 ? ['modified middle'] : i === 100 ? ['added middle', line] : i === 140 ? [] : [line],
    ),
  ].join('\n');
  fs.writeFileSync(path.join(root, 'FTH_CI_v3.3.md'), left);
  fs.writeFileSync(path.join(root, 'FTH_CI_v3.4.md'), right);
  fs.writeFileSync(path.join(root, 'folder', 'ci_rules.yaml'), 'rules: enabled');
  fs.writeFileSync(path.join(root, 'notes.txt'), 'content-only ci');
  return { left, right };
}

export async function verifyPanes(page: Page, comparison: Locator) {
  const left = comparison.getByTestId('diff-old-pane'),
    right = comparison.getByTestId('diff-new-pane');
  await left.scrollIntoViewIfNeeded();
  await left.evaluate(el => {
    el.scrollTop = 0;
  });
  await right.evaluate(el => {
    el.scrollTop = 0;
  });
  await left.hover();
  await page.mouse.wheel(0, 240);
  await page.waitForFunction(() => document.querySelector('[data-testid="diff-old-pane"]')!.scrollTop > 0);
  // Wait for wheel animation to settle before comparing the other pane.
  await page.waitForTimeout(150);
  const leftTop = await left.evaluate(el => el.scrollTop);
  assert.ok(leftTop > 0);
  assert.equal(await right.evaluate(el => el.scrollTop), 0);
  await right.hover();
  await page.mouse.wheel(0, 360);
  await page.waitForFunction(() => document.querySelector('[data-testid="diff-new-pane"]')!.scrollTop > 0);
  await page.waitForTimeout(150);
  assert.ok((await right.evaluate(el => el.scrollTop)) > 0);
  assert.equal(await left.evaluate(el => el.scrollTop), leftTop);
  assert.equal(await comparison.getByRole('separator', { name: 'Vạch chia hai bản' }).isVisible(), true);
  const divider = await comparison
    .getByRole('separator', { name: 'Vạch chia hai bản' })
    .evaluate(el => ({ width: el.getBoundingClientRect().width, css: getComputedStyle(el).width }));
  // Canvas zoom scales the rendered divider; its nominal 4 CSS pixels remain unchanged.
  assert.ok(parseFloat(divider.css) >= 3.99 && divider.width > 0, JSON.stringify(divider));
  const change = comparison.getByLabel('Chọn vùng thay đổi');
  const facts = await change.locator('option').evaluateAll(options => options.map(o => (o as HTMLOptionElement).value));
  assert.equal(facts.length, 5);
  async function atFact(id: string) {
    for (const pane of [left, right]) {
      const anchor = pane.locator(`[data-change="${id}"]`).first();
      assert.equal(
        await anchor.evaluate(el => {
          const row = el.getBoundingClientRect(),
            box = el.parentElement!.getBoundingClientRect();
          return row.bottom > box.top && row.top < box.bottom && el.hasAttribute('data-current');
        }),
        true,
        `Hunk ${id} must be visible and selected in both panes`,
      );
    }
  }
  for (const id of facts) {
    await change.selectOption(id);
    await atFact(id);
  }
  await change.selectOption(facts[0]);
  assert.equal(await left.locator(`[data-change="${facts[0]}"]`).first().getAttribute('data-line'), null);
  assert.equal(await right.locator(`[data-change="${facts[0]}"]`).first().getAttribute('data-line'), '1');
  await change.selectOption(facts.at(-1)!);
  assert.equal(
    await right
      .locator(`[data-change="${facts.at(-1)}"]`)
      .first()
      .getAttribute('data-line'),
    null,
  );
  await comparison.getByRole('button', { name: 'Thay đổi sau', exact: true }).click();
  assert.equal(await change.inputValue(), facts[0]);
  await atFact(facts[0]);
  await comparison.getByRole('button', { name: 'Thay đổi trước', exact: true }).click();
  assert.equal(await change.inputValue(), facts.at(-1));
  await atFact(facts.at(-1)!);
  const ids = await left
    .locator('[data-change]')
    .evaluateAll(elements => elements.map(el => el.getAttribute('data-change')));
  await comparison.getByRole('button', { name: 'Liền dòng', exact: true }).click();
  assert.deepEqual(
    await comparison
      .getByTestId('physical-diff')
      .locator('[data-change]')
      .evaluateAll(elements => elements.map(el => el.getAttribute('data-change'))),
    ids,
  );
  await comparison.getByRole('button', { name: 'Hai cột', exact: true }).click();
}

export async function basicComparisonFlow(page: Page) {
  await advanced(page);
  await goTab(page, 'diff');
  await page.getByLabel('Chọn so sánh FTH_CI_v3.3.md', { exact: true }).waitFor();
  const filter = page.getByLabel('Lọc tên/đường dẫn');
  await filter.fill('CI');
  assert.equal(await page.getByRole('checkbox', { name: /^Chọn so sánh / }).count(), 3);
  assert.equal(await page.getByRole('checkbox', { name: /notes.txt/ }).count(), 0);
  const comparison = page.getByRole('region', { name: 'So sánh tài liệu', exact: true });
  const a = comparison.getByLabel('Tài liệu A'),
    b = comparison.getByLabel('Tài liệu B');
  await page.getByLabel('Chọn so sánh FTH_CI_v3.3.md', { exact: true }).check();
  const aid = await a.inputValue();
  assert.ok(aid);
  assert.equal(await b.inputValue(), '');
  await page.getByLabel('Chọn so sánh FTH_CI_v3.4.md', { exact: true }).check();
  const bid = await b.inputValue();
  assert.ok(bid);
  assert.notEqual(aid, bid);
  await page.getByRole('checkbox', { name: /ci_rules.yaml/ }).check();
  assert.equal(await a.inputValue(), aid);
  assert.equal(await b.inputValue(), bid);
  await filter.fill('folder');
  assert.equal(await page.getByRole('checkbox', { name: /^Chọn so sánh / }).count(), 1);
  assert.equal(await a.inputValue(), aid);
  assert.equal(await b.inputValue(), bid);
  await filter.fill('');
  assert.equal(await page.getByRole('checkbox', { name: /^Chọn so sánh / }).count(), 4);
  await comparison.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
  await comparison.getByTestId('physical-diff').waitFor();
  assert.match(await comparison.getByTestId('comparison-provenance').innerText(), /CURRENT/);
  await verifyPanes(page, comparison);
  if (process.env.M12_SCREENSHOT) await page.screenshot({ path: process.env.M12_SCREENSHOT, fullPage: true });
  await comparison.getByRole('button', { name: 'Đổi A/B', exact: true }).click();
  assert.equal(await a.inputValue(), bid);
  assert.equal(await b.inputValue(), aid);
  return { comparison, a, b, aid, bid, filter };
}
