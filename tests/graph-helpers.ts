import type { Page, Locator } from 'playwright';

export async function drawer(page: Page, name: string) {
  await page.locator('#pm').waitFor();
  if (await page.locator('#pm[data-workbench=simple]').count())
    await page
      .getByRole('group', { name: /^(Giao diện làm việc|Workbench)$/ })
      .getByRole('button', { name: 'Advanced', exact: true })
      .click();
  const button = page.locator(`#rail [data-drawer=${name}]`);
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
  return page.locator('.desk-drawer');
}
export async function closeDrawer(page: Page) {
  if (await page.locator('.desk-drawer').count())
    await page.getByRole('button', { name: /^(Đóng drawer|Close drawer)$/ }).click();
}
export const moduleView = (page: Page, id: string) => page.locator(`[data-node-instance="${id}"]`);
export async function focusModule(page: Page, id: string) {
  const d = await drawer(page, 'modules'),
    details = d.locator('details').last();
  if (!(await details.getAttribute('open').then(v => v !== null))) await details.locator('summary').click();
  await details.locator(`[data-instance-open="${id}"]`).click();
  await closeDrawer(page);
  await moduleView(page, id).waitFor();
}
export async function addModule(page: Page, role: string) {
  const before = await page
    .locator('[data-node-instance]')
    .evaluateAll(ns => ns.map(n => n.getAttribute('data-node-instance')));
  const d = await drawer(page, 'modules');
  await d.locator(`[data-tray-item="${role}"]`).click();
  await closeDrawer(page);
  const view = page.getByTestId(`${role}-surface`).filter({ hasNot: page.locator('[data-never-exists]') });
  await page.waitForFunction(
    ({ before, role }) =>
      [...document.querySelectorAll(`[data-testid="${role}-surface"]`)].some(
        n => !before.includes(n.getAttribute('data-node-instance')),
      ),
    { before, role },
  );
  const id = (await view.evaluateAll(ns => ns.map(n => n.getAttribute('data-node-instance')).filter(Boolean))).find(
    id => !before.includes(id),
  );
  return id!;
}
export async function connectInput(page: Page, target: string, port: string, source?: string, output = 'source') {
  await focusModule(page, target);
  const view = moduleView(page, target),
    details = view.locator('.module-connections');
  if (!(await details.getAttribute('open').then(v => v !== null))) await details.locator('summary').click();
  await view.getByLabel(new RegExp(`^(Đầu vào|Input) ${port}$`)).selectOption(source ? `${source}::${output}` : '');
}
export async function registerFolder(page: Page, path: string) {
  const d = await drawer(page, 'files'),
    input = d.getByLabel('Đường dẫn workspace');
  await d.locator('.files fieldset:enabled').waitFor({ state: 'attached' });
  if (!(await input.isVisible())) await d.locator('summary', { hasText: 'Thêm thư mục' }).click();
  await input.fill(path);
  await d.getByRole('button', { name: 'Đăng ký thư mục', exact: true }).click();
  await page.waitForFunction(
    () =>
      !!document.querySelector<HTMLSelectElement>('[aria-label="Workspace đã đăng ký"]')?.value &&
      !document.querySelector('.studio-work[inert]'),
  );
  const id = await d.getByLabel('Workspace đã đăng ký').inputValue();
  await closeDrawer(page);
  return id;
}
export async function dragWire(page: Page, source: string, output: string, target: string, input: string) {
  await closeDrawer(page);
  await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
  await page.waitForTimeout(120);
  const handle = (id: string, direction: string, port: string): Locator =>
    page.locator(`.react-flow__node[data-id="${id}"] [data-direction="${direction}"][data-port="${port}"]`);
  const a = await handle(source, 'source', output).boundingBox(),
    b = await handle(target, 'target', input).boundingBox();
  if (!a || !b) throw new Error('Missing graph connector');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}
