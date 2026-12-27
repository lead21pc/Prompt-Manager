import type { Page } from 'playwright';

export type Tab = 'home' | 'edit' | 'diff' | 'audit' | 'log' | 'ver' | 'lib' | 'set';
export const goTab = (page: Page, tab: Tab) => page.locator(`#rail [data-tab=${tab}]`).click();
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
  await page.locator('#document-workspace select[aria-label="Workspace đã đăng ký"]:enabled').waitFor();
  if (!await input.isVisible()) await page.locator('.files summary', { hasText: 'Thêm thư mục' }).click();
  await input.fill(folder); await page.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
}
