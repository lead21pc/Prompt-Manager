import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { goTab, language } from './ui-helpers';

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'init.defaultBranch=main', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );

test(
  'Update browser: a new version on the remote is noticed at start, listed, refused over an own edit and taken forward',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-update-ui-')),
      remote = path.join(directory, 'remote.git'),
      app = path.join(directory, 'app'),
      maker = path.join(directory, 'maker');
    git(directory, 'init', '--bare', '-q', remote);
    git(directory, 'clone', '-q', remote, maker);
    fs.writeFileSync(path.join(maker, 'package.json'), '{"version":"0.4.0"}\n');
    fs.writeFileSync(path.join(maker, 'code.ts'), 'one\n');
    git(maker, 'add', '.');
    git(maker, 'commit', '-qm', 'first');
    git(maker, 'push', '-q', 'origin', 'HEAD:main');
    git(directory, 'clone', '-q', remote, app);
    fs.writeFileSync(path.join(maker, 'code.ts'), 'two\n');
    git(maker, 'commit', '-qam', 'feat: a better overview');
    git(maker, 'push', '-q', 'origin', 'HEAD:main');
    process.env.PROMPT_MANAGER_DB_PATH = path.join(directory, 'db.json');
    process.env.PROMPT_MANAGER_WORKSPACE_DATA = path.join(directory, 'data');
    process.env.PROMPT_MANAGER_NO_LISTEN = '1';
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server');
    const server = await startServer({ port: 0, source: app }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      // Each check runs about a dozen git commands and the first one a fetch; on a Windows runner a single check can outlast 8 seconds.
      context.setDefaultTimeout(30000);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      const started = page.waitForResponse(r => r.url().endsWith('/api/update?fetch=1'));
      await page.goto(base);
      assert.equal((await (await started).json()).behind, 1, 'the start check reaches the remote');
      await page.getByRole('button', { name: 'Có bản mới' }).click();
      const panel = page.getByRole('region', { name: 'Cập nhật' });
      assert.match(
        await panel.innerText(),
        /Bản đang chạy 0\.4\.0 · commit \w+ · nhánh main theo origin\/main\.[\s\S]*GitHub có 1 thay đổi mới:\s+feat: a better overview/,
      );
      // Once asked, the next start waits a day.
      assert.ok(await page.evaluate(() => Number(JSON.parse(localStorage.getItem('pm-update-last') || '0')) > 0));
      fs.writeFileSync(path.join(app, 'code.ts'), 'mine\n');
      await panel.getByRole('button', { name: 'Kiểm tra bản mới' }).click();
      await panel.getByRole('alert').filter({ hasText: 'Bạn đã sửa 1 file trong mã của app (code.ts)' }).waitFor();
      assert.equal(await panel.getByRole('button', { name: 'Cập nhật', exact: true }).count(), 0);
      git(app, 'checkout', '-q', '--', 'code.ts');
      await panel.getByRole('button', { name: 'Kiểm tra bản mới' }).click();
      await panel.getByRole('button', { name: 'Cập nhật', exact: true }).click();
      await panel
        .getByRole('status')
        .filter({ hasText: /Đã cập nhật lên commit \w+\. Đóng app rồi mở lại/ })
        .waitFor();
      assert.equal(fs.readFileSync(path.join(app, 'code.ts'), 'utf8').replace(/\r\n/g, '\n'), 'two\n');
      await panel.getByText('Đang ở bản mới nhất.').waitFor();
      assert.equal(await page.getByRole('button', { name: 'Có bản mới' }).count(), 0);
      // Turned off, opening the app asks nobody.
      await panel.getByLabel('Tự kiểm tra khi mở app, mỗi ngày một lần').uncheck();
      await page.evaluate(() => localStorage.setItem('pm-update-last', '0'));
      const asked: string[] = [];
      page.on('request', r => {
        if (r.url().includes('/api/update')) asked.push(r.url());
      });
      await page.reload();
      await page.locator('#rail').waitFor();
      await page.waitForTimeout(300);
      assert.deepEqual(
        asked.map(u => new URL(u).search),
        [''],
      );
      await language(page, 'en');
      await goTab(page, 'set');
      await page.getByRole('region', { name: 'Updates' }).getByText('This is the newest version.').waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
