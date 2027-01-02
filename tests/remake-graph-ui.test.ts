import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import {
  addModule,
  closeDrawer,
  connectInput,
  drawer,
  dragWire,
  focusModule,
  moduleView,
  registerFolder,
} from './graph-helpers';

test(
  'text graph UI: compact drawers, independent module instances, real typed wires, split 2x2 and Testing without Editor persist across restart',
  { timeout: 180000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-text-graph-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'a.md'),
      original = '\uFEFF# Keep\r\nOriginal document.\r\n';
    fs.writeFileSync(file, original);
    fs.writeFileSync(path.join(root, 'b.md'), '# B\nOther document.\n');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { startServer, localWorkspaceApi } = await import('../server');
    const server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(12000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => {
        if (!localStorage.getItem('pm-settings'))
          localStorage.setItem('pm-settings', JSON.stringify({ workbench: 'advanced' }));
      });
      await page.goto(base);
      await page.locator('#rail').waitFor();
      assert.ok((await page.locator('#rail').boundingBox())!.width < 70);
      assert.equal(await page.locator('.desk-drawer').count(), 0);
      assert.equal(await page.locator('.react-flow__node').count(), 0);
      const workspaceId = await registerFolder(page, root),
        studio = () => page.request.get(`${base}/api/local/workspaces/${workspaceId}/studio`).then(r => r.json());
      const quad = (await drawer(page, 'templates')).locator('[data-template=quad]');
      await quad.dragTo(page.locator('.react-flow__pane'), { targetPosition: { x: 700, y: 150 } });
      await closeDrawer(page);
      const sourceA = page
          .locator('[data-node-instance]')
          .filter({ has: page.getByLabel('Nguồn canvas A', { exact: true }) }),
        sourceB = page
          .locator('[data-node-instance]')
          .filter({ has: page.getByLabel('Nguồn canvas B', { exact: true }) });
      await sourceA.waitFor();
      const a = (await sourceA.getAttribute('data-node-instance'))!,
        b = (await sourceB.getAttribute('data-node-instance'))!;
      const fullA = 'Shared context.\nOld line.\nKeep footer.',
        fullB = 'Shared context.\nNew line.\nKeep footer.';
      await focusModule(page, a);
      await sourceA.getByLabel('Bản đầy đủ A', { exact: true }).fill(fullA);
      await focusModule(page, b);
      await sourceB.getByLabel('Bản đầy đủ B', { exact: true }).fill(fullB);
      await focusModule(page, 'diff');
      await moduleView(page, 'diff').getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
      const da = moduleView(page, 'delta-a'),
        db = moduleView(page, 'delta-b');
      await da.getByTestId('delta-group').first().waitFor({ state: 'attached' });
      assert.match(await da.innerText(), /Old line/);
      assert.doesNotMatch(await da.innerText(), /New line|Shared context/);
      assert.match(await db.innerText(), /New line/);
      assert.equal(await page.getByTestId('editor-surface').count(), 0, 'the compare workflow has no Editor');
      assert.notEqual(
        await da
          .locator('.studio-delta-group > div')
          .first()
          .evaluate(el => getComputedStyle(el).color),
        await db
          .locator('.studio-delta-group > div')
          .first()
          .evaluate(el => getComputedStyle(el).color),
      );
      await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
      await page.screenshot({ path: '.cache/graph-quad.png', fullPage: true });
      await focusModule(page, a);
      await page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      const node = page.locator(`.react-flow__node[data-id="${a}"]`),
        beforeMove = await node.boundingBox(),
        grip = (await node.locator('.studio-grip').boundingBox())!;
      // Move away from both source B on the right and its delta panel below.
      await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2 - 80, grip.y + grip.height / 2 - 40, { steps: 6 });
      await page.mouse.up();
      assert.ok(
        (await node.boundingBox())!.x < beforeMove!.x - 60,
        `the grip moves through free space: ${JSON.stringify({ beforeMove, afterMove: await node.boundingBox() })}`,
      );
      const resizer = node.locator('.react-flow__resize-control.handle.bottom.right');
      await resizer.waitFor();
      const handle = (await resizer.boundingBox())!,
        width = (await node.boundingBox())!.width;
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      await page.mouse.move(handle.x + handle.width / 2 + 70, handle.y + handle.height / 2 - 40, { steps: 6 });
      await page.mouse.up();
      assert.ok((await node.boundingBox())!.width > width + 50);
      const d2 = await addModule(page, 'diff'),
        c = await addModule(page, 'source');
      await moduleView(page, c).getByRole('textbox').fill('Shared context.\nThird source.\nKeep footer.');
      await connectInput(page, d2, 'A', c);
      await connectInput(page, d2, 'B', b);
      await moduleView(page, d2).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
      await moduleView(page, d2).getByRole('status').waitFor();
      assert.match(await da.innerText(), /Old line/, 'another instance cannot overwrite this comparison');
      await dragWire(page, d2, 'result', 'delta-a', 'result');
      await page.waitForFunction(() =>
        document.querySelector('[data-node-instance="delta-a"]')?.textContent?.includes('Third source.'),
      );
      await dragWire(page, c, 'source', 'delta-a', 'result');
      assert.match(await da.innerText(), /Third source/); // a source cannot replace a comparison wire
      await connectInput(page, 'delta-a', 'result');
      assert.doesNotMatch(await da.innerText(), /Third source/);
      await connectInput(page, 'delta-a', 'result', d2, 'result');
      await focusModule(page, d2);
      await moduleView(page, d2).getByRole('button', { name: 'Đóng vùng So sánh', exact: true }).click();
      assert.match(await da.innerText(), /Third source/, 'closing a panel keeps its functional session');
      await focusModule(page, d2);
      assert.match(await moduleView(page, d2).innerText(), /Đã phân giải/);
      await connectInput(page, d2, 'A');
      assert.equal(
        await moduleView(page, d2).getByRole('button', { name: 'Phân giải A/B', exact: true }).isEnabled(),
        false,
      );
      assert.doesNotMatch(await da.innerText(), /Third source/);
      // A Testing template receives full sources directly, with its own configuration and scenario nodes.
      const before = await page
        .locator('[data-node-instance]')
        .evaluateAll(ns => ns.map(n => n.getAttribute('data-node-instance')));
      await (await drawer(page, 'templates')).locator('[data-template=testing]').click();
      await closeDrawer(page);
      const created = await page
        .locator('[data-node-instance]')
        .evaluateAll(
          (ns, previous) =>
            ns
              .map(n => ({ id: n.getAttribute('data-node-instance')!, role: n.getAttribute('data-testid') }))
              .filter(n => !previous.includes(n.id)),
          before,
        );
      const trialSources = created.filter(n => n.role === 'source-surface');
      assert.equal(trialSources.length, 2);
      for (const [i, n] of trialSources.entries()) {
        await focusModule(page, n.id);
        await moduleView(page, n.id)
          .getByRole('textbox')
          .fill(i ? fullB : fullA);
      }
      await focusModule(page, 'config');
      const config = moduleView(page, 'config');
      await config.getByLabel('Tên cấu hình', { exact: true }).fill('Independent config');
      await config.getByLabel('Provider phiên thử', { exact: true }).selectOption('codex-cli');
      await config.getByLabel('Model phiên thử', { exact: true }).fill('fixture');
      await config.getByRole('button', { name: 'Lưu cấu hình', exact: true }).click();
      await config.getByRole('status').waitFor();
      await focusModule(page, 'scenario');
      const scenario = moduleView(page, 'scenario');
      await scenario.getByLabel('Tên tình huống', { exact: true }).fill('Keep context');
      await scenario.getByLabel('Nhiệm vụ / đầu vào', { exact: true }).fill('Change a line.');
      await scenario.getByLabel('Tiêu chí đánh giá', { exact: true }).fill('Keep common context.');
      await scenario.getByRole('button', { name: 'Lưu tình huống', exact: true }).click();
      await scenario.getByRole('status').waitFor();
      await focusModule(page, 'trial');
      const trial = moduleView(page, 'trial');
      await trial.getByLabel('Tên phiên thử', { exact: true }).fill('Direct inputs');
      await trial.getByRole('button', { name: 'Kiểm tra đầu vào phiên thử', exact: true }).click();
      await trial.getByRole('checkbox').check();
      await trial.getByRole('button', { name: 'Lưu manifest phiên thử', exact: true }).click();
      await trial.getByTestId('frozen-manifest').waitFor();
      const manifest = (await studio()).manifests[0];
      assert.equal(manifest.left.content, fullA);
      assert.equal(manifest.right.content, fullB);
      assert.equal(manifest.execution, null);
      assert.equal(await page.getByTestId('editor-surface').count(), 0);
      const config2 = await addModule(page, 'config');
      await moduleView(page, config2).getByLabel('Tên cấu hình', { exact: true }).fill('Separate unsaved form');
      assert.equal(await config.getByLabel('Tên cấu hình', { exact: true }).inputValue(), 'Independent config');
      await focusModule(page, config2);
      await moduleView(page, config2).getByRole('button', { name: 'Bỏ sửa cấu hình', exact: true }).click();
      await page.getByRole('button', { name: 'Lưu canvas', exact: true }).click();
      await page.waitForFunction(() =>
        document.querySelector('.studio-status')?.textContent?.includes('Đã lưu canvas'),
      );
      const saved = (await studio()).canvas;
      assert.equal(saved.snapshot.version, 2);
      assert.ok(saved.snapshot.edges.some((e: any) => e.source === d2 && e.target === 'delta-a'));
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.waitForFunction(() => !document.querySelector('.studio-work[inert]'));
      await focusModule(page, 'trial');
      assert.equal(
        await trial.getByTestId('frozen-manifest').getByRole('heading', { name: 'Direct inputs' }).count(),
        1,
      );
      assert.deepEqual((await studio()).manifests[0], manifest);
      await focusModule(page, a);
      assert.equal(await moduleView(page, a).getByRole('textbox').inputValue(), fullA);
      assert.equal(fs.readFileSync(file, 'utf8'), original);
      await page.getByRole('button', { name: 'Vừa khung', exact: true }).click();
      await page.screenshot({ path: '.cache/graph-board.png', fullPage: true });
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
