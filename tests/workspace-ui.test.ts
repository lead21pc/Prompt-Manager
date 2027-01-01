import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Locator, Page } from 'playwright';
import { closeDrawer, drawer } from './graph-helpers';

async function geometry(panel: Locator) {
  return panel.evaluate(el => {
    const box = el.getBoundingClientRect(),
      body = el.querySelector('.drawer-content')!;
    return {
      width: box.width,
      right: box.right,
      bottom: box.bottom,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      overflow: body.scrollWidth - body.clientWidth,
      icons: [...el.querySelectorAll('.bubble')].map(icon => {
        const b = icon.getBoundingClientRect(),
          card = icon.closest('button')!.getBoundingClientRect();
        return { width: b.width, contained: b.left >= card.left && b.right <= card.right && card.right <= box.right };
      }),
    };
  });
}
async function dragWidth(page: Page, panel: Locator, delta: number) {
  const handle = panel.getByRole('separator'),
    b = (await handle.boundingBox())!;
  // Drag midway down the full-height edge, including past the panel while pointer capture is active.
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + delta, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}

test(
  'Workspace drawer: compact contained icons, visible manual resizing, retained width, zoom and viewport limits preserve navigation and drafts',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-workspace-ui-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const filename = 'long_document_name_without_spaces_'.repeat(3) + '.md',
      file = path.join(root, filename);
    fs.writeFileSync(file, '# Workspace\nOriginal instructions.\n');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
      GEMINI_API_KEY: '',
    });
    const { startServer, localWorkspaceApi } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`,
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const post = async (route: string, data: unknown) => {
        const response = await page.request.post(base + '/api/local' + route, { data });
        assert.ok(response.ok(), await response.text());
        return response.json();
      };
      const workspace = await post('/workspaces', { rootPath: root });
      await post(`/workspaces/${workspace.id}/scan`, {});
      await page.goto(base);
      await drawer(page, 'files');
      await page
        .getByRole('button', { name: new RegExp(filename.replaceAll('.', '\\.')) })
        .first()
        .click();
      const editor = page.locator('textarea[data-document]').first();
      await editor.fill('Unsaved workspace draft');
      await drawer(page, 'home');
      const panel = page.locator('.desk-drawer[data-drawer=home]'),
        before = await geometry(panel);
      assert.equal(before.overflow, 0);
      assert.equal(before.icons.length, 3);
      assert.ok(
        before.icons.every(i => i.contained && i.width <= 54),
        JSON.stringify(before),
      );
      const homeNode = await panel.getByTestId('home').evaluate(el => {
        (window as any).workspaceHome = el;
        return !!el;
      });
      assert.ok(homeNode);
      await dragWidth(page, panel, 180);
      const wider = await geometry(panel);
      assert.ok(Math.abs(wider.width - before.width - 180) < 3, JSON.stringify({ before, wider }));
      const handle = panel.getByRole('separator');
      await handle.focus();
      await page.keyboard.press('ArrowLeft');
      assert.ok(Math.abs((await geometry(panel)).width - wider.width + 24) < 3);
      await page.keyboard.press('Shift+ArrowRight');
      const remembered = (await geometry(panel)).width;
      await closeDrawer(page);
      await drawer(page, 'home');
      assert.ok(Math.abs((await geometry(panel)).width - remembered) < 2);
      assert.equal(
        await panel.getByTestId('home').evaluate(el => el === (window as any).workspaceHome),
        true,
        'resizing/reopening keeps the same portal DOM',
      );
      await drawer(page, 'modules');
      assert.equal(
        Math.round((await page.locator('.desk-drawer').boundingBox())!.width),
        340,
        'other drawers retain their existing width',
      );
      await drawer(page, 'home');
      await panel.getByRole('separator').focus();
      await page.keyboard.press('Home');
      assert.ok(Math.abs((await geometry(panel)).width - 270) < 2);
      assert.equal((await geometry(panel)).overflow, 0);
      assert.ok(
        await panel.evaluate(
          el =>
            el.querySelector('.drawer-content')!.getBoundingClientRect().right <=
            el.querySelector('.workspace-drawer-resizer')!.getBoundingClientRect().left,
        ),
        'the resize edge leaves the vertical scrollbar unobstructed',
      );
      await page.keyboard.press('End');
      assert.ok(Math.abs((await geometry(panel)).width - 880) < 2);
      await panel.locator('.drawer-content').evaluate(el => {
        el.scrollTop = el.scrollHeight;
      });
      await dragWidth(page, panel, -200);
      assert.ok((await geometry(panel)).width < 700);
      await panel.locator('.drawer-content').evaluate(el => {
        el.scrollTop = 0;
      });
      await page.screenshot({ path: '.cache/workspace-after.png' });
      // Selection still goes through the existing area controller. The unsaved editor buffer stays owned by its document.
      await panel.locator('[data-area=agents]').click();
      await page.waitForFunction(() => document.querySelector('.studio-toolbar > strong')?.textContent === 'AGENTS.md');
      assert.equal(await editor.inputValue(), 'Unsaved workspace draft');
      assert.equal(fs.readFileSync(file, 'utf8'), '# Workspace\nOriginal instructions.\n');
      const layouts = [
        { width: 960, height: 640, scale: 0.9, lang: 'vi', fontSize: 16 },
        { width: 1024, height: 640, scale: 1.5, lang: 'en', fontSize: 21 },
        { width: 1366, height: 768, scale: 1, lang: 'vi', fontSize: 16 },
        { width: 1920, height: 1080, scale: 0, lang: 'en', fontSize: 16 },
        { width: 3840, height: 2160, scale: 0, lang: 'vi', fontSize: 21 },
      ];
      for (const layout of layouts) {
        const context = await browser.newContext({ viewport: layout });
        await context.addInitScript(settings => {
          localStorage.setItem('pm-settings', JSON.stringify({ ...settings, workbench: 'advanced' }));
          localStorage.setItem('pm-drawer', '"home"');
        }, layout);
        const tab = await context.newPage();
        await tab.goto(base);
        const p = tab.locator('.desk-drawer[data-drawer=home]');
        await p.waitFor();
        const initial = await geometry(p);
        assert.equal(initial.overflow, 0, JSON.stringify({ layout, initial }));
        assert.ok(initial.icons.every(i => i.contained && i.width <= 90));
        assert.ok(initial.right <= layout.width && initial.bottom <= layout.height);
        await dragWidth(tab, p, 120);
        const changed = await geometry(p);
        assert.ok(Math.abs(changed.width - initial.width - 120) < 3, JSON.stringify({ layout, initial, changed }));
        await p.getByRole('separator').focus();
        await tab.keyboard.press('Home');
        const narrow = await geometry(p);
        assert.equal(narrow.overflow, 0, JSON.stringify({ layout, narrow }));
        await tab.keyboard.press('End');
        assert.ok((await geometry(p)).right <= layout.width, 'manual widening stays in the viewport');
        await tab.setViewportSize({ width: 960, height: 640 });
        assert.ok((await geometry(p)).right <= 960, 'shrinking the window constrains an already wide panel');
        await context.close();
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
