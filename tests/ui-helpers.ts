import type { Page } from 'playwright';

export type Tab = 'edit' | 'diff' | 'audit' | 'log' | 'ver' | 'lib' | 'set';
export const goTab = (page: Page, tab: Tab) => page.locator(`#rail [data-tab=${tab}]`).click();
/** Hashes, sources, ranges and revision selections are Advanced controls. */
export const advanced = (page: Page) => page.getByRole('button', { name: 'Nâng cao', exact: true }).click();
/** The folder form is folded away once a folder is open. */
export async function addFolder(page: Page, folder: string) {
  const input = page.getByLabel('Đường dẫn workspace');
  await page.getByRole('complementary', { name: 'Danh sách file' }).locator('summary', { hasText: 'Thêm thư mục' }).waitFor();
  // The registered folders arrive after the first paint and can fold the form; wait for that answer before looking.
  await page.locator('#document-workspace select[aria-label="Workspace đã đăng ký"]:enabled').waitFor();
  if (!await input.isVisible()) await page.locator('.files summary', { hasText: 'Thêm thư mục' }).click();
  await input.fill(folder); await page.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
}
