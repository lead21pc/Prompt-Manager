import { language } from './ui-helpers';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addFolder, advanced } from './ui-helpers';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-export-ui-'));
after(() => fs.rmSync(directory, { recursive: true, force: true }));

test(
  'export browser: the saved file goes where each chosen tool reads it, after a list of what will be written, and nothing is replaced',
  { timeout: 100000 },
  async () => {
    const folder = path.join(directory, 'rules'),
      project = path.join(directory, 'project');
    fs.mkdirSync(folder);
    fs.mkdirSync(project);
    fs.writeFileSync(path.join(folder, 'Quy tắc lõi.md'), '# Scope\n- Ask before any change to a file.\n');
    fs.writeFileSync(path.join(project, 'AGENTS.md'), 'already here\n');
    Object.assign(process.env, {
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      PROMPT_MANAGER_WORKSPACE_DATA: path.join(directory, 'data'),
      PROMPT_MANAGER_NO_LISTEN: '1',
      NODE_ENV: 'production',
    });
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server'),
      server = await startServer({ port: 0 }),
      base = `http://127.0.0.1:${(server.address() as any).port}`;
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      context.setDefaultTimeout(10000);
      const page = await context.newPage(),
        errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await addFolder(page, folder);
      await page.getByRole('button', { name: /Quy tắc lõi\.md markdown/ }).click();
      await page.getByRole('button', { name: 'Xuất…', exact: true }).click();
      const box = page.getByRole('region', { name: 'Xuất', exact: true }),
        planned = box.getByRole('list', { name: 'Sẽ ghi' });
      // The open folder is offered first; AGENTS.md is picked until the person picks otherwise.
      assert.equal(await box.getByLabel('Thư mục xuất').inputValue(), fs.realpathSync(folder));
      await box.getByLabel('Thư mục xuất').fill(project);
      await planned.getByText('đã có, giữ nguyên').waitFor();
      assert.equal(await box.getByRole('button', { name: 'Xuất', exact: true }).isDisabled(), true);
      for (const name of ['Claude Code · Skill', 'Antigravity · Skill', 'Cursor · rule', 'GitHub Copilot'])
        await box.getByRole('checkbox', { name: new RegExp(name) }).check();
      // A skill needs a description; the name comes from the file, without accents.
      await box.getByText('Skill và rule của Cursor cần một mô tả').waitFor();
      assert.equal(await box.getByLabel('Tên skill hoặc rule').inputValue(), 'quy-tac-loi');
      await box.getByLabel('Mô tả', { exact: true }).fill('Quy tắc chung của dự án.');
      await planned.locator('li').nth(4).waitFor();
      assert.deepEqual(await planned.locator('li').allInnerTexts(), [
        'AGENTS.md đã có, giữ nguyên',
        '.claude/skills/quy-tac-loi/SKILL.md file mới',
        '.agents/skills/quy-tac-loi/SKILL.md file mới',
        '.cursor/rules/quy-tac-loi.mdc file mới',
        '.github/copilot-instructions.md file mới',
      ]);
      await advanced(page);
      await box.getByText('Xem nội dung sẽ ghi').click();
      await box.getByText('alwaysApply: true').waitFor();
      // Unsaved text is not what goes out.
      await page.getByRole('textbox', { name: 'Nội dung tài liệu', exact: true }).fill('# Scope\n- Unsaved.\n');
      await box.getByText('chỉ bản đã lưu được xuất').waitFor();
      await box.getByRole('button', { name: 'Xuất 4 file' }).click();
      await box.getByRole('status').filter({ hasText: 'Đã ghi 4 file vào' }).waitFor();
      assert.equal(fs.readFileSync(path.join(project, 'AGENTS.md'), 'utf8'), 'already here\n');
      assert.equal(
        fs.readFileSync(path.join(project, '.claude/skills/quy-tac-loi/SKILL.md'), 'utf8'),
        '---\nname: quy-tac-loi\ndescription: Quy tắc chung của dự án.\n---\n\n# Scope\n- Ask before any change to a file.\n',
      );
      assert.match(
        fs.readFileSync(path.join(project, '.cursor/rules/quy-tac-loi.mdc'), 'utf8'),
        /^---\ndescription: Quy tắc chung của dự án\.\nalwaysApply: true\n---\n/,
      );
      // Asked again, every file is already there and the button has nothing to do.
      await box.getByLabel('Mô tả', { exact: true }).fill('Quy tắc chung.');
      await planned.locator('li[data-status=exists]').nth(4).waitFor();
      assert.equal(await box.getByRole('button', { name: 'Xuất', exact: true }).isDisabled(), true);
      // English, at once.
      await language(page, 'en');
      await page
        .getByRole('region', { name: 'Export', exact: true })
        .getByText('already there, kept')
        .first()
        .waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
    }
  },
);
