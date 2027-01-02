import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { classicCompare } from './ui-helpers';
import { m2Flow, providerFixture } from './m2-workflow';

test(
  'M2 browser: selections, four operations, apply/save, historical/stale/race, diff provenance and workspace invalidation',
  { timeout: 120000 },
  async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-m2-ui-')),
      root = path.join(dir, 'corpus');
    fs.mkdirSync(root);
    process.env.PROMPT_MANAGER_DB_PATH = path.join(dir, 'db.json');
    process.env.PROMPT_MANAGER_NO_LISTEN = '1';
    process.env.NODE_ENV = 'production';
    delete process.env.GEMINI_API_KEY;
    const { startServer } = await import('../server');
    const server = await startServer({ port: 0 });
    const provider = await providerFixture();
    const browser = await chromium.launch({ headless: true, channel: 'msedge' });
    try {
      const page = await browser.newPage();
      await classicCompare(page.context());
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await m2Flow(page, `http://127.0.0.1:${(server.address() as any).port}`, root, provider.baseUrl);
      assert.ok(provider.calls.some(c => c.operation === 'predict' && c.source.diff.facts.length));
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise<void>(r => server.close(() => r()));
      await provider.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
);
