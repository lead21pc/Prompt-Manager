import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyUpdate, checkUpdates } from '../backend/updates';

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'init.defaultBranch=main', ...args],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  ).trim();
const write = (dir: string, name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);

test('updates: what GitHub has, taken only forward and never over the person’s own edits or commits', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-updates-')),
    remote = path.join(dir, 'remote.git'),
    app = path.join(dir, 'app'),
    maker = path.join(dir, 'maker');
  try {
    git(dir, 'init', '--bare', '-q', remote);
    git(dir, 'clone', '-q', remote, maker);
    write(maker, 'package.json', '{"version":"0.4.0"}\n');
    write(maker, 'code.ts', 'one\n');
    git(maker, 'add', '.');
    git(maker, 'commit', '-qm', 'first');
    git(maker, 'push', '-q', 'origin', 'HEAD:main');
    git(dir, 'clone', '-q', remote, app);
    let check = await checkUpdates(app);
    assert.equal(check.source, 'git');
    if (check.source !== 'git') return;
    assert.deepEqual(
      [check.version, check.branch, check.upstream, check.behind, check.ahead, check.edited, check.reached],
      ['0.4.0', 'main', 'origin/main', 0, 0, [], true],
    );
    assert.deepEqual((await applyUpdate(app)).updated, false);

    // Git for Windows may check files out with CRLF line endings (core.autocrlf).
    const read = (folder: string) => fs.readFileSync(path.join(folder, 'code.ts'), 'utf8').replace(/\r\n/g, '\n');
    write(maker, 'code.ts', 'two\n');
    git(maker, 'commit', '-qam', 'feat: second');
    git(maker, 'push', '-q', 'origin', 'HEAD:main');
    // Without asking the remote, nothing new is known yet.
    check = await checkUpdates(app, false);
    assert.deepEqual(check.source === 'git' && [check.behind, check.reached], [0, false]);
    check = await checkUpdates(app);
    assert.deepEqual(check.source === 'git' && [check.behind, check.incoming], [1, ['feat: second']]);
    // An edit of the person's own stops the update and stays as it was.
    write(app, 'code.ts', 'mine\n');
    let result = await applyUpdate(app);
    assert.deepEqual(
      [result.updated, 'reason' in result && result.reason, result.check.source === 'git' && result.check.edited],
      [false, 'edited', ['code.ts']],
    );
    assert.equal(read(app), 'mine\n');
    git(app, 'checkout', '-q', '--', 'code.ts');
    result = await applyUpdate(app);
    assert.equal(result.updated, true);
    assert.equal(read(app), 'two\n');
    assert.deepEqual(result.check.source === 'git' && result.check.behind, 0);
    // A commit of its own: GitHub's next change is reported, not merged.
    write(app, 'note.md', 'x\n');
    git(app, 'add', '.');
    git(app, 'commit', '-qm', 'mine');
    write(maker, 'code.ts', 'three\n');
    git(maker, 'commit', '-qam', 'third');
    git(maker, 'push', '-q', 'origin', 'HEAD:main');
    result = await applyUpdate(app);
    assert.deepEqual([result.updated, 'reason' in result && result.reason], [false, 'ahead']);
    assert.equal(read(app), 'two\n');

    // A copy without git asks for releases only when it knows its repository, and a folder that is not the checkout's top is such a copy.
    const plain = path.join(dir, 'plain');
    fs.mkdirSync(plain);
    write(plain, 'package.json', '{"version":"0.4.0"}');
    const { checkedAt: _at, ...plainCheck } = (await checkUpdates(plain)) as any;
    assert.deepEqual(plainCheck, { source: 'release', version: '0.4.0', latest: null, reached: false });
    const inner = path.join(app, 'inner');
    fs.mkdirSync(inner);
    assert.equal((await checkUpdates(inner, false)).source, 'release');
    assert.deepEqual(await checkUpdates(undefined), { source: 'none', version: '' });
    assert.deepEqual((await applyUpdate(plain)).updated, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('remake does not discover or apply releases from the legacy product', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-remake-updates-'));
  try {
    write(
      dir,
      'package.json',
      JSON.stringify({
        name: 'promptmanager',
        version: '0.1.0',
        repository: 'https://github.com/lead21pc/Prompt-Manager.git',
      }),
    );
    assert.deepEqual(await checkUpdates(dir), { source: 'none', version: '0.1.0' });
    assert.equal((await applyUpdate(dir)).updated, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
