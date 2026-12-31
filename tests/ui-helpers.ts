import type { BrowserContext, Page } from 'playwright';

export type Tab = 'home' | 'edit' | 'diff' | 'audit' | 'log' | 'ver' | 'lib' | 'set';
/** Tests written before 0.4 see Compare as it was: the picker open over the result and the whole text first. Set before the page loads; a choice made in the page stays. */
export const classicCompare = (context: BrowserContext) => context.addInitScript(() => {
  if (!localStorage.getItem('pm-picker')) localStorage.setItem('pm-picker', '"open"');
  if (!localStorage.getItem('pm-compare-view')) localStorage.setItem('pm-compare-view', '"full"');
});
/** The same for a window that is already open, such as Electron's first window: set, then reload. */
export async function classicCompareNow(page: Page) {
  await page.evaluate(() => { localStorage.setItem('pm-picker', '"open"'); localStorage.setItem('pm-compare-view', '"full"'); });
  await page.reload(); await page.locator('#rail').waitFor();
}
/** The saved tool key now focuses a canvas surface; wait for React Flow to measure its first presentation. */
export async function goTab(page: Page, tab: Tab) {
  await page.locator(`#rail [data-tab=${tab}]`).click();
  if (await page.locator('#pm.canvas-app').count()) {
    await (tab === 'edit' ? page.locator('.react-flow__node[data-id=editor]') : page.getByTestId(`${tab}-surface`)).waitFor({ state: 'visible' });
  }
}
/** The save history of one file sits behind the second half of the Versions tab. */
export async function goHistory(page: Page) { await goTab(page, 'ver'); await page.getByRole('button', { name: 'Lịch sử lưu của file', exact: true }).click(); }
/** Hashes, sources, ranges and revision selections are Advanced controls. */
export const advanced = (page: Page) => page.getByRole('button', { name: 'Nâng cao', exact: true }).click();
/** The folder form is folded away once a folder is open. */
export async function addFolder(page: Page, folder: string) {
  const input = page.getByLabel('Đường dẫn workspace');
  if (await page.getByTestId('home').isVisible()) await goTab(page, 'edit');
  await page.getByRole('complementary', { name: 'Danh sách file' }).locator('summary', { hasText: 'Thêm thư mục' }).waitFor();
  // The registered folders arrive after the first paint and can fold the form; wait for that answer before looking.
  await page.locator('.files fieldset:enabled').waitFor({ state: 'attached' });
  if (!await input.isVisible()) await page.locator('.files summary', { hasText: 'Thêm thư mục' }).click();
  await input.fill(folder); await page.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
}
