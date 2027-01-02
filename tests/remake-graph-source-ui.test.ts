import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { addModule, connectInput, focusModule, moduleView, registerFolder } from './graph-helpers';

test(
  'text graph sources: saved-file ports ignore drafts, live ports update, and cloning preserves empty revisions and read failures',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-graph-sources-')),
      root = path.join(directory, 'files');
    fs.mkdirSync(root);
    const file = path.join(root, 'rules.md'),
      original = '\uFEFF# Rules\r\nSaved instruction.\r\n';
    fs.writeFileSync(file, original);
    fs.writeFileSync(path.join(root, 'empty.md'), '');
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
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.setDefaultTimeout(12000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      const workspace = await registerFolder(page, root),
        scan = await page.request
          .post(`${base}/api/local/workspaces/${workspace}/scan`, { data: {} })
          .then(r => r.json());
      const a = scan.documents.find((d: any) => d.relativePath === 'rules.md').id,
        empty = scan.documents.find((d: any) => d.relativePath === 'empty.md').id;
      const editor = await addModule(page, 'editor'),
        edit = moduleView(page, editor);
      await edit.getByLabel('Tài liệu module', { exact: true }).selectOption(a);
      const draft = edit.getByLabel('Nội dung tài liệu', { exact: true });
      await draft.waitFor();
      const source = await addModule(page, 'source');
      await moduleView(page, source).getByRole('textbox').fill('# Rules\nOther instruction.\n');
      const relay = await addModule(page, 'reader');
      await connectInput(page, relay, 'source', editor, 'saved');
      await moduleView(page, relay).getByLabel('Nội dung tài liệu', { exact: true }).waitFor();
      const saved = await addModule(page, 'diff'),
        live = await addModule(page, 'diff');
      for (const [id, upstream, output] of [
        [saved, relay, 'saved'],
        [live, editor, 'source'],
      ]) {
        await connectInput(page, id, 'A', upstream, output);
        await connectInput(page, id, 'B', source);
        await moduleView(page, id).getByRole('button', { name: 'Phân giải A/B', exact: true }).click();
        await moduleView(page, id).getByRole('status').waitFor();
      }
      const post = async (kind: string, value: unknown) => {
        const response = await page.request.post(`${base}/api/local/workspaces/${workspace}/studio/${kind}`, {
          data: { expectedRevision: 0, value },
        });
        assert.ok(response.ok(), await response.text());
        return response.json();
      };
      const config = await post('configs', {
          name: 'Saved inputs',
          kind: 'agents',
          route: 'cli',
          provider: 'codex',
          model: 'fixture',
          effort: '',
          target: '',
          sampleWorkspaceId: '',
        }),
        scenario = await post('scenarios', {
          name: 'Preserve saved input',
          task: 'Read the saved instruction.',
          expected: 'Ignore the document draft.',
        });
      const trialId = await addModule(page, 'trial'),
        trial = moduleView(page, trialId);
      await trial.getByRole('button', { name: 'Tải lại cấu hình và tình huống', exact: true }).click();
      await trial.locator('.trial-inputs select').nth(0).selectOption(config.id);
      await trial.locator('.trial-inputs select').nth(1).selectOption(scenario.id);
      await connectInput(page, trialId, 'A', editor, 'saved');
      await connectInput(page, trialId, 'B', source);
      await trial.getByRole('button', { name: 'Kiểm tra đầu vào phiên thử', exact: true }).click();
      await trial.getByRole('checkbox').check();
      await focusModule(page, editor);
      await draft.fill('# Rules\nUnsaved working instruction.\n');
      await page.waitForFunction(
        id => !document.querySelector(`[data-node-instance="${id}"]`)?.textContent?.includes('Đã phân giải'),
        live,
      );
      const savedResultRetained = await moduleView(page, saved).getByRole('status').isVisible(),
        savedTrialStillConfirmed = await trial.getByRole('checkbox').isChecked();
      assert.equal(fs.readFileSync(file, 'utf8'), original);
      await focusModule(page, editor);
      await edit.getByRole('button', { name: 'Lưu file', exact: true }).click();
      await edit.getByRole('status').filter({ hasText: 'Đã lưu file' }).waitFor();
      await page.waitForFunction(
        id => !document.querySelector(`[data-node-instance="${id}"]`)?.textContent?.includes('Đã phân giải'),
        saved,
      );
      assert.equal(
        await trial.getByRole('checkbox').isChecked(),
        false,
        'a real saved-file change invalidates the trial confirmation',
      );
      const savedBytes = '\uFEFF# Rules\r\nUnsaved working instruction.\r\n';
      assert.equal(fs.readFileSync(file, 'utf8'), savedBytes);

      await focusModule(page, source);
      const sourceView = moduleView(page, source);
      await sourceView.getByRole('textbox').fill('Earlier pasted text must not replace an empty snapshot.');
      await sourceView.getByLabel('Nguồn canvas source', { exact: true }).selectOption(empty);
      const revision = (await page.request.get(`${base}/api/local/documents/${empty}/revisions`).then(r => r.json()))[0]
        .id;
      await sourceView.getByLabel('Revision canvas source', { exact: true }).selectOption(revision);
      const openRevision = async () => {
        const before = await page
          .getByTestId('editor-surface')
          .evaluateAll(ns => ns.map(n => n.getAttribute('data-node-instance')));
        await focusModule(page, source);
        await sourceView.getByRole('button', { name: 'Mở panel soạn từ nguồn', exact: true }).click();
        const id = (
          await page.getByTestId('editor-surface').evaluateAll(ns => ns.map(n => n.getAttribute('data-node-instance')))
        ).find(id => !before.includes(id))!;
        await focusModule(page, id);
        return moduleView(page, id);
      };
      const snapshot = await openRevision(),
        copy = snapshot.getByRole('button', { name: 'Tạo bản soạn riêng từ nguồn', exact: true });
      await page.waitForFunction(
        id => {
          const button = document.querySelector<HTMLButtonElement>(
            `[data-node-instance="${id}"] .module-editor > button`,
          );
          return !!button && !button.disabled;
        },
        await snapshot.getAttribute('data-node-instance'),
      );
      assert.equal(await snapshot.getByLabel('Văn bản module', { exact: true }).inputValue(), '');
      await copy.click();
      const copiedEmptyText = await snapshot.getByLabel('Văn bản module', { exact: true }).inputValue();
      const textRelay = await addModule(page, 'reader');
      await connectInput(page, textRelay, 'source', (await snapshot.getAttribute('data-node-instance'))!);
      await connectInput(page, saved, 'A', textRelay, 'saved');
      assert.equal(
        await moduleView(page, saved).getByRole('button', { name: 'Phân giải A/B', exact: true }).isDisabled(),
        true,
        'a local text clone cannot pretend to be a saved file',
      );
      await page.route(`**/api/local/revisions/${revision}`, route =>
        route.fulfill({ status: 500, json: { error: 'fixture revision read failure' } }),
      );
      const failed = await openRevision();
      await failed.getByRole('alert').filter({ hasText: 'fixture revision read failure' }).waitFor();
      const failedCopyDisabled = await failed
        .getByRole('button', { name: 'Tạo bản soạn riêng từ nguồn', exact: true })
        .isDisabled();
      assert.deepEqual(
        { savedResultRetained, savedTrialStillConfirmed, copiedEmptyText, failedCopyDisabled },
        { savedResultRetained: true, savedTrialStillConfirmed: true, copiedEmptyText: '', failedCopyDisabled: true },
      );
      assert.equal(fs.readFileSync(file, 'utf8'), savedBytes);
      assert.equal(fs.readFileSync(path.join(root, 'empty.md'), 'utf8'), '');
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      localWorkspaceApi.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
