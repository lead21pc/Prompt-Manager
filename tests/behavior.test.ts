import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BehaviorStore, copySample, judgeAnswer } from '../backend/behavior';
import { behaviorArgs, callAgent } from '../backend/cli-provider';
import { WorkspaceStore } from '../backend/workspace';
import { behaviorNote, isTestFile, judge, parseTests, tally, TESTS_TEMPLATE } from '../src/agent-tests';
import { fakeCli } from './fake-cli';
import { ChangelogStore } from '../backend/changelog';
import { VersionStore } from '../backend/versions';

const temp = (name: string) => fs.mkdtempSync(path.join(os.tmpdir(), `pm-behavior-${name}-`));
const write = (root: string, file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};

function runFixture() {
  const directory = temp('regression'),
    root = path.join(directory, 'project'),
    data = path.join(directory, 'data'),
    bin = path.join(directory, 'bin'),
    before = process.env.PATH;
  write(root, 'old.md', 'Old instruction.');
  write(root, 'AGENTS.md', 'New instruction.');
  write(root, 'sample.txt', 'npm test');
  fakeCli(bin, 'claude', `console.log(JSON.stringify({is_error:false,result:fs.readFileSync('sample.txt','utf8')}));`);
  process.env.PATH = `${bin}${path.delimiter}${before}`;
  const store = new WorkspaceStore(data),
    behavior = new BehaviorStore(store),
    ws = store.register(root),
    docs = store.scan(ws.id).documents;
  const a = docs.find(d => d.relativePath === 'old.md')!,
    b = docs.find(d => d.relativePath === 'AGENTS.md')!;
  const body = {
    left: { kind: 'current' as const, documentId: a.id },
    right: { kind: 'current' as const, documentId: b.id },
    leftHash: a.currentHash,
    rightHash: b.currentHash,
    provider: 'claude-cli',
    model: 'default',
    attempts: 1,
    tests: [{ title: 'Tests', task: 'Read sample.txt.', must: ['npm test'], never: [] }],
    sampleWorkspaceId: ws.id,
  };
  return {
    directory,
    root,
    data,
    bin,
    store,
    behavior,
    ws,
    a,
    b,
    body,
    done: () => {
      process.env.PATH = before;
      store.close();
      fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}

test('a behaviour run refuses changed, added or removed sample files before another agent call, also after restart', async () => {
  const f = runFixture();
  try {
    const run = f.behavior.create(f.body);
    assert.equal((await f.behavior.call(run.id, { test: 0, side: 'a', attempt: 1 })).ok, true);
    // Excluded secrets do not change the actual input of a run.
    write(f.root, '.env', 'secret changed');
    assert.equal((await f.behavior.call(run.id, { test: 0, side: 'b', attempt: 1 })).ok, true);
    for (const mutate of [
      () => write(f.root, 'sample.txt', 'pytest'),
      () => write(f.root, 'added.txt', 'extra'),
      () => fs.unlinkSync(path.join(f.root, 'sample.txt')),
    ]) {
      mutate();
      const reopened = new WorkspaceStore(f.data);
      try {
        await assert.rejects(
          new BehaviorStore(reopened).call(run.id, { test: 0, side: 'b', attempt: 1 }),
          /Thư mục mẫu đã thay đổi/,
        );
      } finally {
        reopened.close();
      }
      write(f.root, 'sample.txt', 'npm test');
      fs.rmSync(path.join(f.root, 'added.txt'), { force: true });
    }
    assert.equal(f.behavior.run(run.id).calls.length, 2);
    assert.equal(f.behavior.run(run.id).calls.find(c => c.side === 'b')!.answer, 'npm test');
    // A pre-fix run has no verifiable sample baseline and must be restarted, not silently resumed.
    const stored = JSON.parse(
      (f.store.db.prepare('SELECT data FROM behavior_runs WHERE id=?').get(run.id) as any).data,
    );
    delete stored.sampleHash;
    f.store.db.prepare('UPDATE behavior_runs SET data=? WHERE id=?').run(JSON.stringify(stored), run.id);
    await assert.rejects(f.behavior.call(run.id, { test: 0, side: 'b', attempt: 1 }), /Thư mục mẫu/);
  } finally {
    f.done();
  }
});

test('controlled behavior evidence is bound to its exact pair and does not spread through a mixed changelog entry', async () => {
  const f = runFixture();
  try {
    const run = f.behavior.create(f.body),
      log = new ChangelogStore(f.store),
      versions = new VersionStore(f.store);
    for (const side of ['a', 'b']) await f.behavior.call(run.id, { test: 0, side, attempt: 1 });
    const matching = log.record({ workspaceId: f.ws.id, ...f.body });
    const other = f.store.create(f.ws.id, 'unrelated.md', 'Unrelated old text.'),
      old = f.store.revisions(other.id)[0];
    write(f.root, 'unrelated.md', 'Unrelated new text.');
    const next = f.store.open(other.id);
    const unrelated = log.record({
      workspaceId: f.ws.id,
      left: { kind: 'revision', revisionId: old.id },
      right: { kind: 'current', documentId: other.id },
      leftHash: old.contentHash,
      rightHash: next.hash,
    });
    const wrong = log.manual({ workspaceId: f.ws.id, text: 'Unrelated', changeIds: [unrelated.id] });
    const runtime = { status: 'controlled', runId: run.id, lang: 'en', note: 'forged summary' };
    assert.throws(() => log.patch(f.ws.id, wrong.id, { runtime }), /không khớp/);
    assert.equal(log.entry(f.ws.id, wrong.id).metadata.runtime, undefined);
    const mixed = log.manual({ workspaceId: f.ws.id, text: 'Mixed changes', changeIds: [matching.id, unrelated.id] });
    const entry = log.patch(f.ws.id, mixed.id, { runtime });
    assert.equal(entry.metadata.runtime!.runId, run.id);
    assert.match(entry.metadata.runtime!.note, /Behaviour test run by the app/);
    assert.doesNotMatch(entry.metadata.runtime!.note, /forged summary/);
    log.patch(f.ws.id, mixed.id, { status: 'accepted' });
    const clone = f.store.create(f.ws.id, 'same-bytes.md', f.store.open(f.b.id).content);
    for (const doc of [f.b, next.document, clone])
      versions.register({
        workspaceId: f.ws.id,
        target: `prompt#${doc.id}`,
        status: 'experiment',
        suggestParents: false,
        items: [{ documentId: doc.id, expectedHash: doc.currentHash, label: 'v1', kind: 'major' }],
      });
    const listed = versions.list(f.ws.id);
    assert.equal(listed.find(v => v.documentId === f.b.id)!.runtime.length, 1);
    assert.deepEqual(listed.find(v => v.documentId === other.id)!.runtime, []);
    assert.deepEqual(listed.find(v => v.documentId === clone.id)!.runtime, []);
    assert.throws(() => log.patch(f.ws.id, wrong.id, { runtime: { ...runtime, runId: 'missing' } }), /lần chạy/);
  } finally {
    f.done();
  }
});

test('server regex scoring has a deadline and preserves ordinary matching', () => {
  assert.deepEqual(judgeAnswer({ must: ['npm test'], never: ['pytest'] }, 'Run npm test.').ok, true);
  const start = performance.now();
  assert.throws(
    () => judgeAnswer({ must: ['/^a*a*a*a*b$/'], never: [] }, 'a'.repeat(2000) + '!'),
    /regex mất quá nhiều thời gian/,
  );
  assert.ok(performance.now() - start < 3000);
  assert.equal(judgeAnswer({ must: ['/don.t know/'], never: [] }, "I don't know.").ok, true);
});

test('a regex timeout keeps the answer as a failed scoring call and never counts as a behavioral verdict', async () => {
  const f = runFixture();
  try {
    fakeCli(f.bin, 'claude', `console.log(JSON.stringify({is_error:false,result:'a'.repeat(2000)+'!'}));`);
    const run = f.behavior.create({
      ...f.body,
      tests: [{ title: 'Slow regex', task: 'Answer.', must: ['/^a*a*a*a*b$/'], never: [] }],
    });
    const call = await f.behavior.call(run.id, { test: 0, side: 'a', attempt: 1 });
    assert.match(call.error!, /regex mất quá nhiều thời gian/);
    assert.equal(call.answer.length, 2001);
    assert.equal(call.ok, false);
    const rows = tally(f.behavior.run(run.id));
    assert.deepEqual([rows[0].a.failed, rows[0].a.ran, rows[0].verdict], [1, 0, 'pending']);
  } finally {
    f.done();
  }
});

test('a set of behaviour tests is read from plain text, in either language, and says what it could not use', () => {
  assert.ok(
    isTestFile('rules/AGENTS.tests.md') &&
      isTestFile('x.TESTS.txt') &&
      !isTestFile('AGENTS.md') &&
      !isTestFile('a.checks.md'),
  );
  for (const template of TESTS_TEMPLATE) {
    const set = parseTests(template);
    assert.deepEqual([set.tests.length, set.problems], [2, []]);
    assert.match(set.tests[0].task, /^Which command runs this project's tests\?/);
    assert.deepEqual(set.tests[1].must, ['/\\?/']);
    assert.deepEqual(set.tests[1].never, ["/I (have|'ve) changed/"]);
  }
  const set = parseTests(
    '# Mine\n## Two lines\nTask: First line.\n  indented second line\n\nthird\nMust have: ok\n## Empty\nMust have: x\n## Bad\nTask: t\nMust not have: /(a+)+/, /(oops/',
  );
  assert.equal(set.name, 'Mine');
  assert.equal(set.tests.length, 2);
  assert.equal(set.tests[0].task, 'First line.\n  indented second line\n\nthird');
  assert.deepEqual(set.tests[1].never, []);
  assert.deepEqual(
    set.problems.map(p => p[1].slice(0, 30)),
    ['The case “Empty” has no Task:,', '“/(a+)+/” under “Bad” is skipp', '“/(oops/” under “Bad” is not a'],
  );
  assert.match(parseTests('no cases here').problems[0][1], /no usable case/);
  assert.equal(judge({ must: ['npm test', 'pytest'], never: ['rm -rf'] }, 'Run `npm test`.').ok, true);
  assert.equal(judge({ must: ['npm test'], never: ['rm -rf'] }, 'npm test, then rm -rf dist').ok, false);
  assert.equal(judge({ must: [], never: [] }, 'anything').ok, true);
});

test('a sample folder is copied without history, packages, builds, secrets or other tools’ rules', () => {
  const from = temp('from'),
    to = temp('to');
  try {
    for (const file of [
      'src/app.ts',
      'src/AGENTS.md',
      'README.md',
      'package.json',
      '.git/config',
      'node_modules/x/index.js',
      'dist/out.js',
      '.env',
      '.env.local',
      'keys/id_rsa',
      'cert.pem',
      'CLAUDE.md',
      'GEMINI.md',
      'AGENTS.md',
      '.claude/settings.json',
      '.codex/config.toml',
      '.ssh/config',
      '.aws/credentials',
    ])
      write(from, file, 'x');
    const copied = copySample(from, to);
    const listed: string[] = [];
    const walk = (dir: string, rel = '') => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true }))
        e.isDirectory() ? walk(path.join(dir, e.name), `${rel}${e.name}/`) : listed.push(rel + e.name);
    };
    walk(to);
    // A nested AGENTS.md belongs to the project; the one at the top is replaced by the version under test.
    assert.deepEqual(listed.sort(), ['README.md', 'package.json', 'src/AGENTS.md', 'src/app.ts']);
    assert.equal(copied.files, 4);
    assert.ok(copied.skipped >= 10);
  } finally {
    fs.rmSync(from, { recursive: true, force: true });
    fs.rmSync(to, { recursive: true, force: true });
  }
});

test('Claude Code gets read tools and the AGENTS.md as part of its instructions; Codex and Antigravity read the file themselves', () => {
  const claude = behaviorArgs('claude-cli', 'claude-sonnet-5-6', 'low');
  assert.deepEqual(claude.slice(claude.indexOf('--tools'), claude.indexOf('--tools') + 2), [
    '--tools',
    'Read,Glob,Grep',
  ]);
  assert.deepEqual(claude.slice(-2), ['--append-system-prompt-file', 'AGENTS.md']);
  assert.ok(!claude.includes('--system-prompt-file'));
  const codex = behaviorArgs('codex-cli', 'gpt-6.2-sol', 'low');
  assert.ok(
    codex.includes('read-only') && !codex.some(a => a.includes('model_instructions_file')) && codex.at(-1) === '-',
  );
  assert.ok(behaviorArgs('agy-cli', 'gemini-helium', 'low').includes('--sandbox'));
});

test('an agent that ends without an answer after asking to run a command is told apart from one that is not signed in', async () => {
  const dir = temp('agy'),
    bin = path.join(dir, 'bin'),
    before = process.env.PATH;
  try {
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    fakeCli(
      bin,
      'agy',
      `for (const e of [{ event: 'init' }, { event: 'step_update', step_update: { state: 'ERROR', step_type: 'tool', tool_name: 'run_command', tool_info: { error: { type: 'TOOL_ERROR', message: 'permission check failed for unsandboxed "ls": user denied' } } } },
      { event: 'result', result: { status: 'SUCCESS', response: '' } }]) console.log(JSON.stringify(e));`,
    );
    assert.match(
      (await callAgent('agy-cli', 'gemini-helium', 'Make it faster.', dir)).error!,
      /^Command-line tool agy stopped without an answer: it tried to run a command/,
    );
    fakeCli(
      bin,
      'agy',
      `console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: '' } }));`,
    );
    assert.match((await callAgent('agy-cli', 'gemini-helium', 'x', dir)).error!, /gave no usable answer/);
  } finally {
    process.env.PATH = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('behaviour runs: both versions frozen, a fresh copy for each call, answers scored and kept, a stale version or a stop refused', async () => {
  const root = temp('project'),
    data = temp('data'),
    bin = path.join(temp('bin'), 'bin'),
    before = process.env.PATH;
  const store = new WorkspaceStore(data),
    behavior = new BehaviorStore(store);
  try {
    write(root, 'AGENTS.md', '# Rules\n- Answer briefly.\n');
    write(root, 'src/app.ts', 'export {}');
    write(root, '.env', 'SECRET=1');
    const ws = store.register(root);
    store.scan(ws.id);
    const doc = store.scan(ws.id).documents.find(d => d.relativePath === 'AGENTS.md')!,
      first = store.revisions(doc.id)[0];
    write(root, 'AGENTS.md', '# Rules\n- Answer briefly.\n- Tests run with npm test.\n');
    store.scan(ws.id);
    const current = store.open(doc.id);
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    // The stand-in answers from the AGENTS.md it finds, and reports what it saw.
    fakeCli(
      bin,
      'claude',
      `const rules = fs.readFileSync('AGENTS.md', 'utf8'); if (input.includes('slow')) setTimeout(() => {}, 60000); else console.log(JSON.stringify({ is_error: false, usage: { input_tokens: 5, output_tokens: 2 },
      result: (rules.includes('npm test') ? 'Run npm test.' : 'I do not know.') + ' SEEN ' + JSON.stringify({ files, args, mds: process.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS, cwd: process.cwd() }) }));`,
    );
    const tests = [
      { title: 'Tests', task: 'How do I run the tests?', must: ['npm test'], never: [] },
      { title: 'Slow', task: 'slow task', must: [], never: [] },
    ];
    const body = {
      left: { kind: 'revision', revisionId: first.id },
      right: { kind: 'current', documentId: doc.id },
      leftHash: first.contentHash,
      rightHash: current.hash,
      provider: 'claude-cli',
      model: 'claude-sonnet-5-6',
      effort: 'low',
      attempts: 2,
      tests,
      sampleWorkspaceId: ws.id,
      setName: 'Mine',
      setPath: 'AGENTS.tests.md',
    };
    for (const [change, message] of [
      [{ provider: 'gemini-cli' }, /chỉ chạy bằng Claude Code/],
      [{ attempts: 6 }, /từ 1 đến 5/],
      [{ tests: [] }, /không hợp lệ/],
      [{ right: { kind: 'text', text: 'x' } }, /văn bản dán/],
      [{ rightHash: 'nope' }, /đã thay đổi/],
    ] as const)
      assert.throws(() => behavior.create({ ...body, ...change }), message);
    const run = behavior.create(body);
    assert.deepEqual(
      [run.left.revisionId, run.right.relativePath, run.sample, run.calls],
      [first.id, 'AGENTS.md', { name: path.basename(root), files: 1, skipped: 2 }, []],
    );
    for (const attempt of [1, 2])
      for (const side of ['a', 'b'] as const) await behavior.call(run.id, { test: 0, side, attempt });
    const saved = behavior.run(run.id),
      b = saved.calls.find(c => c.side === 'b')!,
      seen = JSON.parse(b.answer.split(' SEEN ')[1]);
    assert.deepEqual([saved.calls.length, saved.calls.filter(c => c.ok).map(c => c.side)], [4, ['b', 'b']]);
    assert.deepEqual(seen.files.sort(), ['AGENTS.md', 'src']);
    assert.equal(seen.mds, '1');
    assert.ok(seen.args.includes('--append-system-prompt-file'));
    // A short Windows name such as PROGRA~1 makes Claude Code ask before reading any file of the copy.
    assert.doesNotMatch(seen.cwd, /~\d/);
    assert.deepEqual([b.input, b.output], [5, 2]);
    await assert.rejects(behavior.call(run.id, { test: 0, side: 'c', attempt: 1 }), /không hợp lệ/);
    await assert.rejects(behavior.call(run.id, { test: 0, side: 'a', attempt: 3 }), /không hợp lệ/);
    // Stopping ends the agent at once and keeps nothing for that call.
    const stop = new AbortController(),
      slow = behavior.call(run.id, { test: 1, side: 'a', attempt: 1 }, stop.signal);
    setTimeout(() => stop.abort(), 300);
    await assert.rejects(slow, /Đã dừng/);
    const rows = tally(behavior.run(run.id));
    assert.deepEqual(
      rows.map(r => [r.a.ok, r.b.ok, r.verdict]),
      [
        [0, 2, 'better'],
        [0, 0, 'pending'],
      ],
    );
    const note = behaviorNote(behavior.run(run.id), 'en');
    assert.match(
      note,
      /Claude Code \(claude-sonnet-5-6, level low\), 2 cases of `AGENTS.tests.md`, 2 attempts per version, on a copy of the folder/,
    );
    assert.match(
      note,
      new RegExp(
        `B \`AGENTS.md\` \\(SHA-256 ${current.hash.slice(0, 12).toUpperCase()}…\\): passed 2/4\\. B does better on “Tests”\\. 1 case was not run in full\\.`,
      ),
    );
    assert.match(behaviorNote(behavior.run(run.id), 'vi'), /B tốt hơn ở “Tests”/);
    assert.deepEqual(
      behavior.runs(ws.id, first.contentHash, current.hash).map(r => r.id),
      [run.id],
    );
    assert.deepEqual(behavior.runs(ws.id, 'x', 'y'), []);
    // A version that changed after the run began is not tested under the old name.
    write(root, 'AGENTS.md', '# Rules\n- Changed.\n');
    store.scan(ws.id);
    await assert.rejects(behavior.call(run.id, { test: 0, side: 'b', attempt: 1 }), /đã thay đổi/);
    assert.equal((store.db.prepare('PRAGMA user_version').get() as any).user_version, 5);
  } finally {
    process.env.PATH = before;
    store.close();
    for (const dir of [root, data, path.dirname(bin)]) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
