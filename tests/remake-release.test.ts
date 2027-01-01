import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { applyUpdate, checkUpdates } from '../backend/updates';

test('integrated release metadata agrees with the lockfile and never discovers or applies a legacy update', async () => {
  const source = path.resolve('.'),
    pkg = JSON.parse(fs.readFileSync('package.json', 'utf8')),
    lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
  assert.equal(pkg.name, 'promptmanager');
  assert.equal(pkg.version, '0.6.0');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw new Error('Unexpected remote update discovery');
  };
  try {
    assert.deepEqual(await checkUpdates(source, true), { source: 'none', version: pkg.version });
    assert.equal((await applyUpdate(source)).updated, false);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previous;
  }
});
