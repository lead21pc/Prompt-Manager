import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';

test('development server does not serve backend data as static files', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-dev-'));
  const dataDir = path.resolve('data');
  const existed = fs.existsSync(dataDir);
  fs.mkdirSync(dataDir, { recursive: true });
  const fixture = path.join(dataDir, `m0-fixture-${randomUUID()}.json`);
  fs.writeFileSync(fixture, JSON.stringify({ marker: 'backend-only-fixture' }));
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      NODE_ENV: 'development',
      DISABLE_HMR: 'true',
      PROMPT_MANAGER_NO_LISTEN: '0',
      PROMPT_MANAGER_DB_PATH: path.join(directory, 'db.json'),
      GEMINI_API_KEY: '',
    },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Development server startup timed out')), 15000);
      child.stdout.on('data', data => {
        if (data.toString().includes('Booted successfully')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      child.on('exit', () => {
        clearTimeout(timeout);
        reject(new Error('Development server exited before readiness'));
      });
    });
    const response = await fetch(`http://127.0.0.1:3000/data/${path.basename(fixture)}`);
    assert.equal(response.status, 403);
    assert.equal((await response.text()).includes('backend-only-fixture'), false);
  } finally {
    child.kill();
    if (child.exitCode === null) await once(child, 'exit');
    fs.unlinkSync(fixture);
    if (!existed && fs.readdirSync(dataDir).length === 0) fs.rmdirSync(dataDir);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
