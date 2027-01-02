import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { addFolder, goTab } from './ui-helpers';

const area = async (page: Page, kind: string) => {
  await goTab(page, 'home');
  await page.locator(`[data-area=${kind}]`).click();
  await goTab(page, 'edit');
};
const list = (page: Page) => page.locator('.files > fieldset > .tree').getByRole('button');

test(
  'a custom instruction copies as the system part of an API request, and a filled prompt as the user message',
  { timeout: 90000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-api-request-')),
      root = path.join(directory, 'root');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'support.md'), "# Role\nYou are a support assistant. Say 'I do not know'.\n");
    fs.writeFileSync(path.join(root, 'ask.md'), 'Summarise {{topic}} in one line.\n');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
    });
    const { startServer } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`,
      browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        permissions: ['clipboard-read', 'clipboard-write'],
      });
      context.setDefaultTimeout(8000);
      const page = await context.newPage(),
        errors: string[] = [],
        outside: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('request', r => {
        if (!r.url().startsWith(base)) outside.push(r.url());
      });
      const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
      await page.goto(base);
      await addFolder(page, root);
      const side = page.locator('.side-pane'),
        format = side.getByLabel('Dạng request API', { exact: true }),
        copy = side.getByRole('button', { name: 'Sao chép request API', exact: true });

      // A custom instruction: the preview offers the request, with the text as the system prompt.
      await area(page, 'ci');
      await list(page).filter({ hasText: 'support.md' }).click();
      await format.selectOption('openai:powershell');
      await copy.click();
      await side.getByRole('status').filter({ hasText: 'Thay USER_MESSAGE bằng tin nhắn người dùng.' }).waitFor();
      const command = await clipboard(),
        body = JSON.parse(command.slice(command.indexOf('\n') + 1, command.indexOf("\n'@")));
      assert.match(command, /^\$body = @'\n/);
      assert.deepEqual(body.messages, [
        { role: 'system', content: "# Role\nYou are a support assistant. Say 'I do not know'.\n" },
        { role: 'user', content: 'USER_MESSAGE' },
      ]);
      assert.match(command, /'Authorization' = "Bearer \$env:OPENAI_API_KEY"/);

      // A prompt: the filled text is the user message, and no system part is added.
      await area(page, 'prompt');
      await list(page).filter({ hasText: 'ask.md' }).click();
      await side.getByLabel('topic', { exact: true }).fill('the release notes');
      await format.selectOption('anthropic:json');
      await copy.click();
      await side
        .getByRole('status')
        .filter({ hasText: /^Đã sao chép\.$/ })
        .waitFor();
      const request = JSON.parse(await clipboard());
      assert.deepEqual(request.messages, [{ role: 'user', content: 'Summarise the release notes in one line.\n' }]);
      assert.equal(request.system, undefined);
      // Copying reads nothing from the network and changes no file.
      assert.equal(fs.readFileSync(path.join(root, 'ask.md'), 'utf8'), 'Summarise {{topic}} in one line.\n');
      assert.deepEqual(outside, []);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
