import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import type { Page } from 'playwright';
import { addFolder, advanced, goTab } from './ui-helpers';

export async function m3Provider() {
  const calls: any[] = [];
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = JSON.parse(raw),
      payload = JSON.parse(body.messages.at(-1).content);
    calls.push(payload);
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        model: 'm3-actual-fixture',
        choices: [
          {
            message: {
              content: JSON.stringify({
                entry: 'Đề xuất fixture M3',
                rationale: 'Từ diff',
                uncertainties: ['Chưa kiểm chứng runtime'],
                proposedHistoricalDate: {
                  value: '2020-01-01',
                  basis: 'Fixture suy đoán',
                  uncertainty: 'Chưa có bằng chứng ngày',
                },
              }),
            },
          },
        ],
      }),
    );
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  return {
    calls,
    baseUrl: `http://127.0.0.1:${(server.address() as any).port}/v1`,
    close: () => new Promise<void>(r => server.close(() => r())),
  };
}
export async function m3Flow(page: Page, base: string, root: string, baseUrl: string) {
  fs.writeFileSync(path.join(root, 'a.md'), '# Rule\nold authority\n');
  fs.writeFileSync(path.join(root, 'b.md'), '# Rule\nnew authority\n');
  // Begin with no configured key: the complete manual flow must work offline.
  await page.goto(base);
  await addFolder(page, root);
  await advanced(page);
  await goTab(page, 'diff');
  await page.getByLabel('Chọn so sánh a.md', { exact: true }).check();
  await page.getByLabel('Chọn so sánh b.md', { exact: true }).check();
  const comp = page.getByRole('region', { name: 'So sánh tài liệu', exact: true });
  const compare = async () => {
    await comp.getByRole('button', { name: 'So sánh A/B', exact: true }).click();
    await comp.getByTestId('physical-diff').waitFor();
  };
  await compare();
  await comp.getByRole('button', { name: 'Ghi Change', exact: true }).click();
  await goTab(page, 'log');
  const log = page.getByRole('region', { name: 'Changelog', exact: true });
  await log.getByText('Change đã ghi (1)', { exact: true }).waitFor();
  const first = (await log.getByRole('checkbox').first().getAttribute('aria-label'))!.replace('Chọn Change ', '');
  await goTab(page, 'diff');
  await comp.getByRole('button', { name: 'Đổi A/B', exact: true }).click();
  await compare();
  await comp.getByRole('button', { name: 'Ghi Change', exact: true }).click();
  await goTab(page, 'log');
  await log.getByText('Change đã ghi (2)', { exact: true }).waitFor();
  const second = (await log.getByRole('checkbox').filter({ visible: true }).all()).length;
  assert.equal(second, 2);
  await log.getByLabel('Entry thủ công', { exact: true }).fill('Entry thủ công M3');
  await log.getByRole('button', { name: 'Tạo Entry thủ công', exact: true }).click();
  const manual = log.getByTestId('changelog-entry').and(page.locator('[data-origin=manual]'));
  await manual.waitFor();
  await log.getByLabel(`Chọn Change ${first}`, { exact: true }).check();
  await manual.getByRole('button', { name: 'Gắn Change đã chọn', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('[data-testid="changelog-entry"] details summary').length >= 2,
  );
  await manual.getByLabel('Nội dung Entry', { exact: true }).fill('Entry thủ công đã duyệt');
  await manual.getByRole('button', { name: 'Chấp nhận Entry', exact: true }).click();
  await manual.getByText('Đã duyệt', { exact: true }).waitFor();
  assert.equal(await manual.getByLabel('Nội dung Entry', { exact: true }).getAttribute('readonly'), '');
  assert.equal(await manual.locator('summary').filter({ hasText: 'Xem evidence' }).count(), 2);
  fs.writeFileSync(path.join(root, 'a.md'), 'LATER FILE');
  fs.unlinkSync(path.join(root, 'b.md'));
  await page.reload();
  await goTab(page, 'log');
  await manual.waitFor();
  for (const summary of await manual.locator('summary').filter({ hasText: 'Xem evidence' }).all())
    await summary.click();
  assert.match(await manual.innerText(), /old authority/);
  assert.match(await manual.innerText(), /new authority/);
  assert.doesNotMatch(await manual.innerText(), /LATER FILE/);
  page.once('dialog', d => d.accept());
  await manual.getByRole('button', { name: 'Mở lại để sửa Entry', exact: true }).click();
  await manual.getByText('Đề xuất', { exact: true }).waitFor();
  assert.equal(await manual.getByLabel('Nội dung Entry', { exact: true }).inputValue(), 'Entry thủ công đã duyệt');
  await manual.getByLabel('Nội dung Entry', { exact: true }).fill('Entry chỉnh lại');
  assert.match(await manual.innerText(), /Chưa có kết quả kiểm thử hành vi/);
  await manual.getByLabel('Kiểm chứng hành vi', { exact: true }).selectOption('user-reported');
  await manual.getByLabel('Ghi chú kiểm chứng hành vi', { exact: true }).fill('Chat mới, ổn định.');
  await manual.getByRole('button', { name: 'Chấp nhận Entry', exact: true }).click();
  await manual.getByText('Đã duyệt', { exact: true }).waitFor();
  assert.match(await manual.innerText(), /Hành vi do người dùng báo cáo: Chat mới, ổn định\./);
  assert.match(await manual.innerText(), /Kiểm tra cấu trúc B: 21 ký tự/);
  const state = await page.request.post(base + '/api/ai/state', {
    data: {
      providers: { openai: { enabled: true, apiKey: 'm3-fixture-key-only', baseUrl, defaultModel: 'm3-fixture' } },
    },
  });
  assert.ok(state.ok());
  await page.reload();
  await goTab(page, 'log');
  await log.getByRole('checkbox').first().check();
  await log.getByText('Đề xuất changelog bằng LLM', { exact: true }).click();
  await log.getByLabel('Provider changelog').selectOption('openai');
  await log.getByLabel('Model changelog').fill('m3-fixture');
  // Delay the real response, change selection, then release: old response cannot bind to the new Change.
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>(r => {
      release = r;
    }),
    intercepted = new Promise<void>(r => {
      started = r;
    });
  await page.route('**/api/local/changelog/propose', async route => {
    const response = await route.fetch();
    started();
    await gate;
    await route.fulfill({ response });
  });
  await log.getByRole('button', { name: 'Tạo đề xuất Entry', exact: true }).click();
  await intercepted;
  const original = await log.getByRole('checkbox').first().getAttribute('aria-label');
  await log.getByRole('checkbox').first().uncheck();
  await log.getByRole('checkbox').nth(1).check();
  release();
  await page.unrouteAll({ behavior: 'wait' });
  assert.equal(await log.getByTestId('changelog-entry').count(), 1);
  await log.getByRole('button', { name: 'Tải lại changelog', exact: true }).click();
  const llm = log.getByTestId('changelog-entry').and(page.locator('[data-origin=llm]'));
  await llm.waitFor();
  const workspaces = await (await page.request.get(base + '/api/local/workspaces')).json();
  const workspaceId = workspaces.activeWorkspaceId;
  const saved = await (await page.request.get(base + `/api/local/changelog/entries?workspaceId=${workspaceId}`)).json();
  const proposal = saved.find((e: any) => e.origin === 'llm');
  assert.equal(proposal.status, 'proposed');
  assert.equal(proposal.evidence.length, 1);
  assert.equal(proposal.evidence[0].change.id, original!.replace('Chọn Change ', ''));
  assert.match(await llm.innerText(), /đề xuất ngày 2020-01-01; chưa xác minh/);
  await llm.getByLabel('Nội dung Entry', { exact: true }).fill('LLM được chỉnh');
  await llm.getByRole('button', { name: 'Chấp nhận Entry', exact: true }).click();
  await llm.getByText('Đã duyệt', { exact: true }).waitFor();
  await llm.getByText('Nguồn đề xuất LLM và bản gốc', { exact: true }).click();
  assert.match(await llm.innerText(), /Đề xuất fixture M3/);
  await log.getByLabel('Lọc trạng thái changelog').selectOption('rejected');
  assert.equal(await log.getByTestId('changelog-entry').count(), 0);
  await log.getByLabel('Lọc trạng thái changelog').selectOption('accepted');
  assert.equal(await log.getByTestId('changelog-entry').count(), 2);
  const docs = await log.getByLabel('Lọc tài liệu changelog').locator('option').all();
  await log.getByLabel('Lọc tài liệu changelog').selectOption((await docs[1].getAttribute('value')) as string);
  assert.equal(await log.getByTestId('changelog-entry').count(), 2);
  return { workspaceId };
}
