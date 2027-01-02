import type { BrowserContext, Page } from 'playwright';
import { addModule, closeDrawer, connectInput, drawer, focusModule, moduleView } from './graph-helpers';
export type Tab = 'home' | 'edit' | 'diff' | 'audit' | 'log' | 'ver' | 'lib' | 'set';
export const classicCompare = (context: BrowserContext) =>
  context.addInitScript(() => {
    const settings = JSON.parse(localStorage.getItem('pm-settings') || '{}');
    if (!settings.workbench)
      localStorage.setItem('pm-settings', JSON.stringify({ ...settings, workbench: 'advanced' }));
    if (!localStorage.getItem('pm-picker')) localStorage.setItem('pm-picker', '"open"');
    if (!localStorage.getItem('pm-compare-view')) localStorage.setItem('pm-compare-view', '"full"');
  });
export async function classicCompareNow(page: Page) {
  await page.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('pm-settings') || '{}');
    localStorage.setItem('pm-settings', JSON.stringify({ ...settings, workbench: 'advanced' }));
    localStorage.setItem('pm-picker', '"open"');
    localStorage.setItem('pm-compare-view', '"full"');
  });
  await page.reload();
  await page.locator('#rail').waitFor();
}
/** Regression fixtures use the actual drawer and module input controls, rather than an old page-switch shell. */
export async function goTab(page: Page, tab: Tab) {
  await page.locator('#rail').waitFor();
  if (['home', 'lib', 'set', 'log'].includes(tab)) {
    await drawer(page, tab);
    return;
  }
  const selectedPassage = await page.locator('[data-node-instance] textarea').evaluateAll(ns => {
    const candidates = ns.filter(
      n =>
        (n as HTMLTextAreaElement).selectionEnd > (n as HTMLTextAreaElement).selectionStart &&
        (n.hasAttribute('data-document') || n.getAttribute('aria-label') === 'Nội dung snapshot'),
    );
    const n = candidates.find(n => n === document.activeElement) || candidates.at(-1);
    return n?.closest('[data-node-instance]')?.getAttribute('data-node-instance');
  });
  const documentId = (await page.locator('textarea[data-document]').count())
    ? await page.locator('textarea[data-document]').first().getAttribute('data-document')
    : null;
  const d = await drawer(page, 'modules'),
    details = d.locator('details').last();
  if (!(await details.getAttribute('open').then(v => v !== null))) await details.locator('summary').click();
  let id =
    tab === 'edit' && (await details.locator('[data-instance-open=reader]').count())
      ? 'reader'
      : tab === 'edit'
        ? 'editor'
        : tab;
  if (await details.locator(`[data-instance-open="${id}"]`).count()) {
    await details.locator(`[data-instance-open="${id}"]`).click();
    await closeDrawer(page);
  } else id = await addModule(page, tab === 'edit' ? 'editor' : tab);
  const view = moduleView(page, id);
  await view.waitFor();
  if (tab === 'diff') {
    const expand = view.getByRole('button', { name: /^(Khung chọn và phân tích|Picker and analysis)$/ });
    if ((await expand.getAttribute('aria-expanded')) !== 'true') await expand.click();
    await focusModule(page, id);
  }
  if (tab === 'audit' && selectedPassage) await connectInput(page, id, 'selection', selectedPassage, 'selection');
  else if (tab === 'audit' && documentId) {
    const owner = await page
      .locator('textarea[data-document]')
      .first()
      .evaluate(n => n.closest('[data-node-instance]')!.getAttribute('data-node-instance'));
    await connectInput(page, id, 'source', owner!, 'saved');
  }
  if (tab === 'ver') {
    if (
      documentId &&
      (await view
        .getByLabel(/^(Tài liệu module|Module document)$/)
        .locator(`option[value="${documentId}"]`)
        .count())
    )
      await view.getByLabel(/^(Tài liệu module|Module document)$/).selectOption(documentId);
    const label = await page.locator('.studio-toolbar > strong').innerText();
    const area = label.includes('AGENTS') ? 'agents' : label.includes('Prompt') ? 'prompt' : 'ci';
    await view.getByLabel(/^(Khu module|Module area)$/).selectOption(area);
  }
  if (tab === 'edit') await drawer(page, 'files');
}
export async function goHistory(page: Page) {
  await goTab(page, 'ver');
  await page.getByRole('button', { name: /^(Lịch sử lưu của file|Save history of a file)$/ }).click();
}
export async function advanced(page: Page) {
  await drawer(page, 'set');
  await page.getByRole('checkbox', { name: /^(Hiện chi tiết|Show details)$/ }).check();
  await closeDrawer(page);
}
export async function saveBoard(page: Page) {
  const button = page.getByRole('button', { name: /^(Lưu canvas|Save canvas)$/ });
  if (await button.isEnabled()) {
    const saved = page.waitForResponse(r => r.request().method() === 'PUT' && /\/studio\/canvas$/.test(r.url()));
    await button.click();
    const response = await saved;
    if (!response.ok()) throw new Error(`Canvas save: ${response.status()} ${await response.text()}`);
  }
}
export async function language(page: Page, value: 'vi' | 'en') {
  await drawer(page, 'set');
  await page
    .getByRole('button', { name: value === 'en' ? 'English' : 'Tiếng Việt', exact: true })
    .last()
    .click();
  await closeDrawer(page);
}
export async function addFolder(page: Page, folder: string) {
  if (await page.locator('#pm[data-workbench=simple]').count()) await drawer(page, 'files');
  const compare = page
    .getByTestId('diff-surface')
    .filter({ has: page.locator('.comparison-sources') })
    .first();
  const fileDrawer = (await page.locator('#rail [data-drawer=files]').getAttribute('aria-expanded')) === 'true';
  let scope =
    !fileDrawer && (await compare.isVisible()) ? compare.locator('.comparison-sources') : await drawer(page, 'files');
  if (!fileDrawer && (await compare.isVisible())) await closeDrawer(page);
  const input = scope.getByLabel('Đường dẫn workspace');
  await scope.locator('fieldset:enabled').waitFor({ state: 'attached' });
  if (!(await input.isVisible())) await scope.locator('summary', { hasText: 'Thêm thư mục' }).click();
  await input.fill(folder);
  await scope.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
}
