import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { callCli, findCli } from '../backend/cli-provider';
import { ChangelogStore } from '../backend/changelog';
import { callProvider, publicAIState } from '../backend/execution';
import { resolveOperation, runOperation } from '../backend/llm-operation';
import { WorkspaceStore } from '../backend/workspace';
import { measurePrompt } from '../src/prompt-check';
import { fakeCli } from './fake-cli';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pm-prompt-check-'));
const provider = (id: string) => ({
  providers: { [id]: { id, name: id, enabled: true, baseUrl: '', defaultModel: 'default' } },
});

test('command-line tools: prompt through stdin, fixed safe arguments, empty folder, errors without the tool’s own output', async () => {
  const dir = folder(),
    bin = path.join(dir, 'bin with space'),
    before = process.env.PATH,
    codexBefore = process.env.CODEX_HOME;
  try {
    // A Codex home without a sign-in file, so that the calls keep --ignore-user-config on any computer.
    process.env.CODEX_HOME = path.join(dir, 'no-codex-home');
    process.env.PATH = path.join(dir, 'nothing');
    assert.equal(findCli('claude-cli'), undefined);
    assert.equal(publicAIState(provider('claude-cli')).providers['claude-cli'].installed, false);
    assert.match((await callCli('claude-cli', 'default', 'x')).error!, /claude was not found/);
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    fakeCli(
      bin,
      'claude',
      `console.log(JSON.stringify({ result: JSON.stringify({ args, input, files, system: files.includes('system.md') ? fs.readFileSync('system.md', 'utf8') : undefined, memory: [process.env.CLAUDE_CODE_DISABLE_CLAUDE_MDS, process.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY] }), is_error: false, usage: { input_tokens: 5, output_tokens: 7 }, modelUsage: { 'some-model': {} } }));`,
    );
    // Codex writes one event a line; the answer is the last agent message, and every turn reports its usage.
    fakeCli(
      bin,
      'codex',
      `console.error('progress'); for (const event of [{ type: 'thread.started' }, { type: 'item.completed', item: { type: 'agent_message', text: 'draft' } }, { type: 'turn.completed', usage: { input_tokens: 3, output_tokens: 4, reasoning_output_tokens: 1 } },
      { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ args, input, files, system: files.includes('system.md') ? fs.readFileSync('system.md', 'utf8') : undefined }) } }, { type: 'turn.completed', usage: { input_tokens: 2, output_tokens: 1 } }]) console.log(JSON.stringify(event)); console.log('not an event');`,
    );
    fakeCli(
      bin,
      'gemini',
      `console.log('notice'); console.log(JSON.stringify({ response: JSON.stringify({ args, input, files }) }));`,
    );
    const text = 'Việt "quoted" & %PATH% $(x)\n'.repeat(3000);
    const expected: Record<string, string[]> = {
      'claude-cli': [
        '-p',
        '--output-format',
        'json',
        '--tools',
        '',
        '--strict-mcp-config',
        '--no-session-persistence',
        '--disable-slash-commands',
        '--setting-sources',
        'project',
        '--model',
        'm-1',
        '--system-prompt-file',
        'system.md',
      ],
      'codex-cli': [
        'exec',
        '--skip-git-repo-check',
        '--sandbox',
        'read-only',
        '--ephemeral',
        '--color',
        'never',
        '--json',
        '--ignore-user-config',
        '--model',
        'm-1',
        '-c',
        'model_instructions_file=system.md',
        '-',
      ],
      'gemini-cli': ['--output-format', 'json', '--model', 'm-1'],
    };
    for (const [id, args] of Object.entries(expected)) {
      const result = await callProvider(
        { modelConfig: { provider: id, modelName: 'm-1', temperature: 0 }, systemInstruction: 'POLICY' },
        text,
        provider(id),
      );
      // Claude and Codex get the app's instructions in place of their own, from a file in their empty folder; Claude also gets none of the person's CLAUDE.md files.
      assert.equal(result.success, true, id);
      assert.deepEqual(
        JSON.parse(result.text),
        id === 'claude-cli'
          ? { args, input: text, files: ['system.md'], system: 'POLICY', memory: ['1', '1'] }
          : id === 'codex-cli'
            ? { args, input: text, files: ['system.md'], system: 'POLICY' }
            : { args, input: `POLICY\n\n${text}`, files: [] },
      );
      if (id === 'claude-cli') {
        assert.equal(result.tokensUsed, 12);
        assert.deepEqual(result.usage, { input: 5, output: 7 });
        assert.equal(result.actualModel, 'some-model');
      }
      if (id === 'codex-cli') {
        assert.equal(result.tokensUsed, 10);
        assert.deepEqual(result.usage, { input: 5, output: 5, reasoning: 1 });
      }
      // The reasoning level reaches each tool in its own form, and nothing else typed reaches the command line.
      const effort = {
        'claude-cli': ['--effort', 'low'],
        'codex-cli': ['-c', 'model_reasoning_effort=low'],
        'gemini-cli': [],
      }[id]!;
      const system = {
        'claude-cli': ['--system-prompt-file', 'system.md'],
        'codex-cli': ['-c', 'model_instructions_file=system.md'],
        'gemini-cli': [],
      }[id]!;
      const plain = args.slice(0, args.length - system.length - (args.includes('-') ? 1 : 0));
      assert.deepEqual(JSON.parse((await callCli(id, 'm-1', 'x', undefined, 'low')).text).args, [
        ...plain,
        ...effort,
        ...(args.includes('-') ? ['-'] : []),
      ]);
      for (const bad of ['low high', 'ultra', '"x"', 'low&calc'])
        assert.match((await callCli(id, 'm-1', 'x', undefined, bad)).error!, /not allowed/);
      assert.equal(JSON.parse((await callCli(id, 'default', 'x')).text).args.includes('--model'), false);
      for (const bad of ['a & calc', '--help', 'x"y', '%PATH%', 'a|b', 'a\nb'])
        assert.match((await callCli(id, bad, 'x')).error!, /not allowed/);
    }
    assert.match(
      (
        await callProvider(
          { modelConfig: { provider: 'codex-cli', modelName: '', temperature: 0 }, systemInstruction: '' },
          'x',
          { providers: { 'codex-cli': { ...provider('codex-cli').providers['codex-cli'], enabled: false } } },
        )
      ).error!,
      /disabled/,
    );
    for (const body of [
      `console.error('token sk-secret'); console.log('sk-secret'); process.exit(3);`,
      `console.log('not json sk-secret');`,
      `console.log(JSON.stringify({ is_error: true, result: 'sk-secret' }));`,
    ]) {
      fakeCli(bin, 'claude', body);
      const result = await callCli('claude-cli', 'default', 'x');
      assert.equal(result.success, false);
      assert.match(result.error!, /signed in/);
      assert.doesNotMatch(JSON.stringify(result), /sk-secret/);
    }
    fakeCli(bin, 'claude', 'setInterval(() => {}, 1000);');
    const started = Date.now();
    assert.match((await callCli('claude-cli', 'default', 'x', 700)).error!, /too long/);
    assert.ok(Date.now() - started < 8000);
  } finally {
    process.env.PATH = before;
    if (codexBefore === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = codexBefore;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('pasted text: compared and audited without a folder, stale hashes refused, never recorded as evidence', async () => {
  const dir = folder(),
    root = path.join(dir, 'root'),
    bin = path.join(dir, 'bin'),
    before = process.env.PATH;
  fs.mkdirSync(root);
  const store = new WorkspaceStore(path.join(dir, 'data'));
  try {
    const left = { kind: 'text' as const, text: 'Luôn trả lời ngắn.\r\nKhông bịa.' },
      right = { kind: 'text' as const, text: 'Luôn trả lời đủ.\nKhông bịa.' };
    const compared = store.compare(left, right);
    assert.equal(compared.facts.length, 1);
    assert.equal(compared.left.kind, 'text');
    assert.equal(compared.left.documentId, '');
    assert.notEqual(compared.left.contentHash, compared.right.contentHash);
    assert.equal(store.compare(left, { ...left }).facts.length, 0);
    for (const text of ['', '  \n', 7, undefined])
      assert.throws(() => store.compare(left, { kind: 'text', text } as any), /đang trống/);

    fs.writeFileSync(path.join(root, 'a.md'), 'Luôn trả lời ngắn.\nKhông bịa.\n');
    const workspace = store.register(root),
      document = store.scan(workspace.id).documents[0];
    const mixed = store.compare({ kind: 'current', documentId: document.id }, right);
    assert.equal(mixed.facts.length, 2);
    assert.throws(
      () =>
        new ChangelogStore(store).record({
          workspaceId: workspace.id,
          left: { kind: 'current', documentId: document.id },
          right,
          leftHash: mixed.left.contentHash,
          rightHash: mixed.right.contentHash,
        }),
      /văn bản dán/,
    );
    assert.equal(new ChangelogStore(store).changes(workspace.id).length, 0);

    process.env.PATH = `${bin}${path.delimiter}${before}`;
    fakeCli(
      bin,
      'claude',
      `const sent = JSON.parse(input.slice(input.indexOf('{'))); console.log(JSON.stringify({ result: JSON.stringify({ findings: [{ finding: 'f', classification: 'ambiguity', evidence: sent.source.selections[0].selectedText.slice(0, 18), impact: 'i', uncertainty: 'u' }] }) }));`,
    );
    const selection = {
      documentId: '',
      source: right,
      contentHash: compared.right.contentHash,
      range: { start: 0, end: right.text.length },
      selectedText: right.text,
    };
    const request = {
      contractVersion: 'm2-v1' as const,
      workspaceId: '',
      operation: 'audit' as const,
      selections: [selection],
      provider: 'claude-cli',
      model: 'default',
    };
    const response = await runOperation(store, request, provider('claude-cli'));
    assert.equal(response.execution.success, true, response.execution.error);
    assert.equal(response.result!.operation === 'audit' && response.result.findings[0].quoteVerified, true);
    assert.deepEqual(response.selections[0].source, { kind: 'text', text: '' });
    assert.throws(
      () =>
        resolveOperation(store, { ...request, selections: [{ ...selection, contentHash: compared.left.contentHash }] }),
      /đã cũ/,
    );
    assert.throws(
      () =>
        resolveOperation(store, {
          ...request,
          selections: [{ ...selection, documentId: document.id, source: { kind: 'current', documentId: document.id } }],
        }),
      /Thiếu workspace/,
    );
    const diff = resolveOperation(store, {
      ...request,
      selections: [],
      diff: {
        left,
        right,
        leftHash: compared.left.contentHash,
        rightHash: compared.right.contentHash,
        factIds: ['change-1'],
      },
    });
    assert.equal(diff.diff!.facts[0].newText, 'Luôn trả lời đủ.');
  } finally {
    process.env.PATH = before;
    store.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('measurements for checking by hand', () => {
  const text =
    '# Vai trò\nLuôn trả lời bằng tiếng Việt nhé.\n- Luôn trả lời bằng tiếng Việt nhé.\nChào {{tên}}, xem [ĐIỀN VÀO] và <TÊN FILE>, không phải [link](x) hay [1].\nVăn luônđây\nNever guess.';
  const facts = measurePrompt(text);
  assert.deepEqual(facts.blanks, ['{{tên}}', '[ĐIỀN VÀO]', '<TÊN FILE>']);
  assert.deepEqual(
    facts.repeated.map(r => r.lines),
    [[2, 3]],
  );
  assert.deepEqual(facts.absolutes, [2, 3, 6]);
  assert.equal(facts.chars, text.length);
  assert.equal(facts.lines, 6);
});
