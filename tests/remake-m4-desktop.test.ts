import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import type { ElectronApplication } from 'playwright';
import { WorkspaceStore } from '../backend/workspace';
import { VersionStore } from '../backend/versions';
import { InstallationStore } from '../backend/installations';
import { addModule, focusModule, moduleView } from './graph-helpers';
import { saveBoard } from './ui-helpers';

test(
  'M4 Electron: installation and immutable traces survive process restart and fresh checks observe disk changes',
  { timeout: 120000 },
  async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m4-electron-')),
      profile = path.join(directory, 'profile'),
      root = path.join(directory, 'source'),
      target = path.join(directory, 'AGENTS.md');
    fs.mkdirSync(root);
    const text = '\uFEFF# Desktop\r\nKeep this instruction.\r\n';
    fs.writeFileSync(path.join(root, 'AGENTS.md'), text);
    fs.writeFileSync(target, text);
    const seed = new WorkspaceStore(path.join(profile, 'workspace'));
    try {
      const w = seed.register(root),
        doc = seed.scan(w.id).documents[0],
        v = new VersionStore(seed).register({
          workspaceId: w.id,
          target: 'agents-md#Desktop',
          status: 'active',
          suggestParents: false,
          items: [{ documentId: doc.id, expectedHash: doc.currentHash, label: 'v1.0', kind: 'major' }],
        })[0];
      new InstallationStore(seed).create(w.id, {
        name: 'Desktop installation',
        versionId: v.id,
        instructionPath: target,
        configPaths: [],
      });
    } finally {
      seed.close();
    }
    const env: NodeJS.ProcessEnv = { ...process.env, PROMPT_MANAGER_USER_DATA: profile, GEMINI_API_KEY: '' };
    delete env.ELECTRON_RUN_AS_NODE;
    const launch = () => electron.launch({ args: [path.resolve('.')], cwd: directory, env, timeout: 40000 });
    let app: ElectronApplication | undefined;
    try {
      app = await launch();
      let page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.locator('#rail').waitFor();
      const id = await addModule(page, 'ver');
      await moduleView(page, id).getByLabel('Khu module', { exact: true }).selectOption('agents');
      let panel = moduleView(page, id).getByTestId('installation-panel');
      await panel.getByTestId('installation-binding').waitFor();
      await panel.getByRole('button', { name: 'Đối chiếu và ghi trace', exact: true }).click();
      await panel.getByTestId('installation-trace').filter({ hasText: 'Khớp byte với phiên bản' }).waitFor();
      await saveBoard(page);
      await page.evaluate(() => localStorage.clear());
      await app.close();
      app = undefined;
      fs.writeFileSync(target, '# Changed outside app\n');
      app = await launch();
      page = await app.firstWindow();
      page.setDefaultTimeout(12000);
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      });
      page.on('pageerror', e => errors.push(e.message));
      await page.locator('#rail').waitFor();
      await focusModule(page, id);
      panel = moduleView(page, id).getByTestId('installation-panel');
      await panel.getByTestId('installation-trace').filter({ hasText: 'Khớp byte với phiên bản' }).waitFor();
      await panel.getByRole('button', { name: 'Đối chiếu và ghi trace', exact: true }).click();
      await panel.getByTestId('installation-trace').filter({ hasText: 'Lệch phiên bản dự kiến' }).waitFor();
      assert.equal(await panel.getByTestId('installation-trace').count(), 2);
      assert.equal(fs.readFileSync(target, 'utf8'), '# Changed outside app\n');
      assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), text);
      assert.deepEqual(errors, []);
    } finally {
      await app?.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  },
);
