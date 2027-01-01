import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
import { m2Flow, providerFixture } from './m2-workflow';
import { classicCompareNow } from './ui-helpers';

test(
  'M2 Electron production: shared backend/provider, selection/result, draft-only apply, stale/race and Predict',
  { timeout: 120000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m2-electron-')),
      root = path.join(dir, 'corpus');
    fs.mkdirSync(root);
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PROMPT_MANAGER_USER_DATA: path.join(dir, 'data'),
      GEMINI_API_KEY: '',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const provider = await providerFixture();
    let app: Awaited<ReturnType<typeof electron.launch>> | undefined;
    try {
      app = await electron.launch({ args: [path.resolve('.')], env, cwd: os.tmpdir(), timeout: 40000 });
      const page = await app.firstWindow();
      await page.locator('#rail').waitFor();
      await classicCompareNow(page);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await m2Flow(page, 'http://127.0.0.1:43128', root, provider.baseUrl);
      assert.ok(provider.calls.some(c => c.operation === 'predict' && c.source.diff.facts.length));
      assert.deepEqual(errors, []);
      assert.equal(fs.readFileSync(path.join(dir, 'data', 'desktop.log'), 'utf8').includes('fixture-key-only'), false);
    } finally {
      await app?.close();
      await provider.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
