import type { Page } from 'playwright';

export async function openTrialNode(page: Page, id: 'config' | 'scenario' | 'trial') {
  await page.locator(`#rail [data-tray-item=${id}]`).click();
  const surface = page.getByTestId(`${id}-surface`); await surface.waitFor();
  return surface;
}
export async function saveTrialInputs(page: Page) {
  const config = await openTrialNode(page, 'config');
  await config.getByLabel('Tên cấu hình', { exact: true }).fill('Cấu hình giữ dữ liệu');
  await config.getByLabel('Provider ID', { exact: true }).fill('codex');
  await config.getByLabel('Model phiên thử', { exact: true }).fill('fixture-model');
  await config.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
  await config.getByRole('status').filter({ hasText: 'Đã lưu cấu hình.' }).waitFor();
  const scenario = await openTrialNode(page, 'scenario');
  await scenario.getByLabel('Tên tình huống', { exact: true }).fill('Đổi tiêu đề');
  await scenario.getByLabel('Nhiệm vụ / đầu vào', { exact: true }).fill('Đổi tiêu đề, giữ phần còn lại.');
  await scenario.getByLabel('Tiêu chí đánh giá', { exact: true }).fill('Giữ toàn bộ nội dung ngoài tiêu đề.');
  await scenario.getByRole('button', { name: 'Lưu tình huống', exact: true }).click();
  await scenario.getByRole('status').filter({ hasText: 'Đã lưu tình huống.' }).waitFor();
}
export async function prepareTrial(page: Page, name = 'Phiên thử bất biến') {
  const trial = await openTrialNode(page, 'trial');
  await trial.getByLabel('Tên phiên thử', { exact: true }).fill(name);
  await trial.getByRole('checkbox').check();
  await trial.getByRole('button', { name: 'Lưu manifest phiên thử', exact: true }).click();
  await trial.getByTestId('frozen-manifest').waitFor();
  return trial;
}
