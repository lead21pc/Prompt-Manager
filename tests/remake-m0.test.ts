import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { WorkspaceStore } from '../backend/workspace';
import { ChangelogStore } from '../backend/changelog';
import { VersionStore } from '../backend/versions';
import { BehaviorStore } from '../backend/behavior';
import { fakeCli } from './fake-cli';

function inventory(root: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of fs.readdirSync(root).sort()) {
    const file = path.join(root, name);
    if (fs.statSync(file).isDirectory())
      for (const [child, hash] of Object.entries(inventory(file))) files[`${name}/${child}`] = hash;
    else files[name] = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  }
  return files;
}

test('remake M0: closed-profile backup restores ids, snapshots, drafts, recovery, accepted evidence, versions and offline trial calls', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptmanager-m0-'));
  const root = path.join(dir, 'files'),
    profile = path.join(dir, 'profile'),
    data = path.join(profile, 'workspace'),
    bin = path.join(dir, 'bin');
  fs.mkdirSync(root);
  fs.mkdirSync(profile);
  fs.writeFileSync(path.join(profile, 'db.json'), JSON.stringify({ fixture: 'provider settings, not a live key' }));
  fs.writeFileSync(path.join(profile, 'language'), 'vi');
  fs.mkdirSync(path.join(profile, 'Local Storage'));
  fs.writeFileSync(path.join(profile, 'Local Storage', 'fixture'), 'browser state fixture');
  fs.writeFileSync(path.join(root, 'old.md'), 'old instruction');
  fs.writeFileSync(path.join(root, 'AGENTS.md'), 'new instruction');
  const beforePath = process.env.PATH;
  fakeCli(bin, 'claude', `console.log(JSON.stringify({is_error:false,result:'fixture answer'}));`);
  process.env.PATH = `${bin}${path.delimiter}${beforePath}`;
  let store: WorkspaceStore | undefined = new WorkspaceStore(data);
  try {
    const ws = store.register(root),
      docs = store.scan(ws.id).documents;
    const a = store.open(docs.find(d => d.relativePath === 'old.md')!.id),
      b = store.open(docs.find(d => d.relativePath === 'AGENTS.md')!.id);
    const pair = {
      left: { kind: 'current' as const, documentId: a.document.id },
      right: { kind: 'current' as const, documentId: b.document.id },
      leftHash: a.hash,
      rightHash: b.hash,
    };
    const behavior = new BehaviorStore(store),
      run = behavior.create({
        ...pair,
        provider: 'claude-cli',
        model: 'default',
        attempts: 1,
        tests: [{ title: 'Fixture', task: 'Answer.', must: ['fixture'], never: [] }],
      });
    await behavior.call(run.id, { test: 0, side: 'a', attempt: 1 });
    await behavior.call(run.id, { test: 0, side: 'b', attempt: 1 });
    const log = new ChangelogStore(store),
      change = log.record({ workspaceId: ws.id, ...pair });
    const entry = log.manual({ workspaceId: ws.id, text: 'Fixture evidence', changeIds: [change.id] });
    log.patch(ws.id, entry.id, { runtime: { status: 'controlled', runId: run.id, lang: 'vi' } });
    log.patch(ws.id, entry.id, { status: 'accepted' });
    const version = new VersionStore(store).register({
      workspaceId: ws.id,
      target: 'chatgpt:paid',
      status: 'active',
      suggestParents: false,
      items: [{ documentId: b.document.id, expectedHash: b.hash, label: 'v1', kind: 'major' }],
    })[0];
    store.saveDraft(b.document.id, 'first unsaved draft', b.hash);
    store.saveDraft(b.document.id, 'latest unsaved draft', b.hash, Date.now() + 6 * 60_000);
    const recovery = store.recovery(b.document.id),
      revisions = store.revisions(b.document.id);
    const originalFiles = inventory(root);
    store.close();
    store = undefined;
    const originalProfile = inventory(profile),
      backup = path.join(dir, 'backup'),
      restored = path.join(dir, 'restored');
    fs.cpSync(profile, backup, { recursive: true, errorOnExist: true, force: false });
    fs.cpSync(backup, restored, { recursive: true, errorOnExist: true, force: false });
    assert.deepEqual(inventory(profile), originalProfile);
    assert.deepEqual(inventory(restored), originalProfile);
    store = new WorkspaceStore(path.join(restored, 'workspace'));
    assert.equal((store.db.prepare('PRAGMA integrity_check').get() as any).integrity_check, 'ok');
    assert.equal(store.list()[0].id, ws.id);
    assert.equal(store.open(b.document.id).hash, b.hash);
    assert.deepEqual(store.revisions(b.document.id), revisions);
    assert.equal(store.draft(b.document.id)!.content, 'latest unsaved draft');
    assert.deepEqual(store.recovery(b.document.id), recovery);
    const restoredEntry = new ChangelogStore(store).entry(ws.id, entry.id);
    assert.equal(restoredEntry.status, 'accepted');
    assert.equal(restoredEntry.evidence[0].available, true);
    assert.equal(restoredEntry.metadata.runtime!.runId, run.id);
    assert.equal(new VersionStore(store).list(ws.id)[0].id, version.id);
    assert.equal(new BehaviorStore(store).run(run.id).calls.length, 2);
    assert.equal(store.revision(a.revisions[0].id).content, a.content);
    assert.deepEqual(inventory(root), originalFiles);
    assert.deepEqual(inventory(profile), originalProfile);
    assert.equal(
      fs.readFileSync(path.join(restored, 'db.json'), 'utf8'),
      fs.readFileSync(path.join(profile, 'db.json'), 'utf8'),
    );
  } finally {
    process.env.PATH = beforePath;
    store?.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
