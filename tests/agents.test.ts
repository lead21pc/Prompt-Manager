import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { callCli, cause, cliCommand, codexHome } from '../backend/cli-provider';
import { callProvider } from '../backend/execution';
import { previewOperation } from '../backend/llm-operation';
import { WorkspaceStore } from '../backend/workspace';
import { AGENTS, OVERHEAD, efforts, estimateTokens, familyOf, instant, routeOf } from '../src/agents';
import { differences } from '../src/differences';
import { fakeCli } from './fake-cli';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pm-agents-'));

test('the agents: three families, each on a tool and an API, answering at the lowest level in Simple mode', () => {
  assert.deepEqual(
    AGENTS.map(a => [a.family, a.cli, a.api, a.models[0].id]),
    [
      ['claude', 'claude-cli', 'anthropic', 'claude-sonnet-5-6'],
      ['chatgpt', 'codex-cli', 'openai', 'gpt-6.2-sol'],
      ['gemini', 'agy-cli', 'gemini', 'gemini-helium'],
    ],
  );
  assert.deepEqual(
    [
      familyOf('codex-cli'),
      routeOf('codex-cli'),
      familyOf('gemini'),
      routeOf('gemini'),
      familyOf('ollama'),
      routeOf('gemini-cli'),
    ],
    ['chatgpt', 'cli', 'gemini', 'api', undefined, undefined],
  );
  assert.deepEqual(
    [
      instant('claude', 'cli', 'claude-sonnet-5-6'),
      instant('chatgpt', 'api', 'gpt-6.2-sol'),
      instant('chatgpt', 'api', 'gpt-6-luna'),
      instant('gemini', 'api', 'gemini-helium'),
      instant('gemini', 'cli', 'gemini-helium'),
    ],
    ['low', 'low', 'none', 'minimal', 'low'],
  );
  assert.deepEqual(efforts('gemini', 'cli', 'gemini-4-carbon'), ['low', 'medium', 'high']);
  // A typed model gets the levels of the agent's everyday model.
  assert.deepEqual(efforts('claude', 'api', 'claude-something-new'), efforts('claude', 'api', 'claude-sonnet-5-6'));
  // A model the person typed, older or from a compatible endpoint, gets no reasoning level unless one is chosen in Advanced mode.
  assert.deepEqual(
    [
      instant('chatgpt', 'api', 'gpt-4o-mini'),
      instant('claude', 'api', 'claude-something-new'),
      instant('gemini', 'cli', 'gemini-helium-high'),
    ],
    [undefined, undefined, 'low'],
  );
  assert.equal(estimateTokens('abcd'.repeat(100)), 100);
  assert.equal(estimateTokens('ăâ'.repeat(10)), 10);
});

test('a tool’s own error words become a cause a person can act on, and are never shown', async () => {
  assert.deepEqual(
    [
      'Rate limit reached for your plan',
      'model "x" not found',
      'Please run /login · Invalid API key',
      'something else',
    ].map(cause),
    ['quota', 'model', 'sign-in', undefined],
  );
  const dir = folder(),
    bin = path.join(dir, 'bin'),
    before = process.env.PATH;
  try {
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    for (const [words, expected] of [
      ['You have hit your usage limit secret-account@example.com', /usage limit of your account/],
      ['Model claude-x is not available on your plan secret-account@example.com', /does not offer model m-1/],
      ['OAuth token expired secret-account@example.com', /not signed in/],
    ] as const) {
      fakeCli(
        bin,
        'claude',
        `console.log(JSON.stringify({ is_error: true, result: ${JSON.stringify(words)} })); process.exit(1);`,
      );
      const result = await callCli('claude-cli', 'm-1', 'x');
      assert.equal(result.success, false);
      assert.match(result.error!, expected);
      assert.doesNotMatch(JSON.stringify(result), /secret-account/);
    }
  } finally {
    process.env.PATH = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a tool that writes its error only to stderr still gets a cause, and the words stay hidden', async () => {
  const dir = folder(),
    bin = path.join(dir, 'bin'),
    before = process.env.PATH;
  try {
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    for (const [words, expected] of [
      [
        'An unexpected critical error occurred: Resource has been exhausted (e.g. check quota). (Status: 429) secret-account@example.com',
        /usage limit of your account/,
      ],
      [
        'This client is no longer supported for Gemini Code Assist for individuals. To continue using Gemini, please migrate to the Antigravity suite of products. secret-account@example.com',
        /no longer serves your account/,
      ],
    ] as const) {
      fakeCli(bin, 'gemini', `process.stderr.write(${JSON.stringify(words)}); process.exit(1);`);
      const result = await callCli('gemini-cli', 'default', 'x');
      assert.equal(result.success, false);
      assert.match(result.error!, expected);
      assert.doesNotMatch(JSON.stringify(result), /secret-account/);
    }
    // A tool that answered is not judged by what it wrote to stderr.
    fakeCli(
      bin,
      'gemini',
      `process.stderr.write('Warning: quota nearly reached'); console.log(JSON.stringify({ response: 'fine' }));`,
    );
    assert.deepEqual(await callCli('gemini-cli', 'default', 'x'), {
      text: 'fine',
      success: true,
      tokensUsed: undefined,
      usage: undefined,
      actualModel: undefined,
    });
  } finally {
    process.env.PATH = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Antigravity: the prompt as one JSON message on stdin, the level inside the model name, a sandbox', async () => {
  const dir = folder(),
    bin = path.join(dir, 'bin'),
    before = process.env.PATH;
  try {
    process.env.PATH = `${bin}${path.delimiter}${before}`;
    fakeCli(
      bin,
      'agy',
      `const sent = JSON.parse(input); console.log(JSON.stringify({ event: 'init', init: { model: 'x' } })); console.log(JSON.stringify({ event: 'step_update', step_update: { text_delta: 'draft' } }));
      console.log(JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: JSON.stringify({ args, sent, files }), usage: { input_tokens: 9, output_tokens: 3, thinking_tokens: 2 } } }));`,
    );
    const result = await callCli('agy-cli', 'gemini-helium', 'Việt "x" & %PATH%', undefined, 'medium', 'POLICY');
    assert.equal(result.success, true, result.error);
    const seen = JSON.parse(result.text);
    assert.deepEqual(seen.args, [
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--sandbox',
      '--disable-slash-commands',
      '--model',
      'gemini-helium-medium',
      '-p',
      '',
    ]);
    assert.deepEqual(seen.sent, { event: 'user', message: { role: 'user', content: 'POLICY\n\nViệt "x" & %PATH%' } });
    assert.deepEqual(seen.files, []);
    assert.deepEqual(result.usage, { input: 9, output: 5, reasoning: 2 });
    assert.equal(result.tokensUsed, 14);
    assert.equal(
      JSON.parse((await callCli('agy-cli', 'gemini-4-neon-high', 'x')).text).args.at(-3),
      'gemini-4-neon-high',
    );
    assert.equal(JSON.parse((await callCli('agy-cli', 'gemini-helium', 'x')).text).args.at(-3), 'gemini-helium-low');
    for (const level of ['minimal', 'max', 'none'])
      assert.match((await callCli('agy-cli', 'gemini-helium', 'x', undefined, level)).error!, /not allowed/);
    fakeCli(
      bin,
      'agy',
      `console.log(JSON.stringify({ event: 'result', result: { status: 'ERROR', response: '', error: 'RESOURCE_EXHAUSTED quota secret-account' } })); process.exit(1);`,
    );
    const quota = await callCli('agy-cli', 'gemini-helium', 'x');
    assert.match(quota.error!, /^Command-line tool agy reached the usage limit/);
    assert.doesNotMatch(quota.error!, /secret/);
  } finally {
    process.env.PATH = before;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('APIs: the reasoning level in each provider’s own field, usage by kind, and a cause for each HTTP status', async () => {
  const seen: { url: string; body: any }[] = [];
  let status = 200;
  const stub = http
    .createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      seen.push({ url: req.url!, body: JSON.parse(body) });
      if (status !== 200) {
        res.writeHead(status);
        res.end('sk-secret must never escape');
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      if (req.url!.includes('/messages'))
        res.end(
          JSON.stringify({
            model: 'claude-sonnet-5-6',
            stop_reason: 'end_turn',
            content: [
              { type: 'thinking', thinking: '' },
              { type: 'text', text: 'A' },
            ],
            usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 4 },
          }),
        );
      else if (req.url!.includes('generateContent'))
        res.end(
          JSON.stringify({
            candidates: [{ content: { role: 'model', parts: [{ text: 'G' }] }, finishReason: 'STOP' }],
            modelVersion: 'gemini-helium',
            usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 2, thoughtsTokenCount: 3, totalTokenCount: 12 },
          }),
        );
      else
        res.end(
          JSON.stringify({
            model: 'gpt-6.2-sol',
            choices: [{ message: { content: 'O' }, finish_reason: 'stop' }],
            usage: {
              prompt_tokens: 8,
              completion_tokens: 6,
              completion_tokens_details: { reasoning_tokens: 4 },
              total_tokens: 14,
            },
          }),
        );
    })
    .listen(0, '127.0.0.1');
  await once(stub, 'listening');
  const base = `http://127.0.0.1:${(stub.address() as any).port}`;
  const state = {
    providers: Object.fromEntries(
      ['anthropic', 'openai', 'gemini'].map(id => [
        id,
        {
          id,
          name: id,
          enabled: true,
          apiKey: 'sk-secret',
          baseUrl: id === 'gemini' ? base : `${base}/v1`,
          defaultModel: 'm',
        },
      ]),
    ),
  };
  const ask = (provider: string, effort?: string, temperature?: number) =>
    callProvider(
      { modelConfig: { provider, modelName: `${provider}-model`, effort, temperature }, systemInstruction: 'POLICY' },
      'TEXT',
      state,
    );
  try {
    const claude = await ask('anthropic', 'low', 0.2);
    assert.deepEqual([claude.text, claude.usage, claude.tokensUsed], ['A', { input: 15, output: 4 }, 19]);
    assert.deepEqual(seen.at(-1)!.body, {
      model: 'anthropic-model',
      messages: [{ role: 'user', content: 'TEXT' }],
      max_tokens: 16000,
      system: 'POLICY',
      output_config: { effort: 'low' },
    });
    const gpt = await ask('openai', 'low', 0.2);
    assert.deepEqual([gpt.text, gpt.usage, gpt.tokensUsed], ['O', { input: 8, output: 6, reasoning: 4 }, 14]);
    // Reasoning models refuse sampling settings; without a level the old fields stay.
    assert.deepEqual(seen.at(-1)!.body, {
      model: 'openai-model',
      messages: [
        { role: 'system', content: 'POLICY' },
        { role: 'user', content: 'TEXT' },
      ],
      reasoning_effort: 'low',
    });
    await ask('openai', undefined, 0.2);
    assert.deepEqual([seen.at(-1)!.body.temperature, seen.at(-1)!.body.reasoning_effort], [0.2, undefined]);
    const gemini = await ask('gemini', 'minimal');
    assert.deepEqual([gemini.text, gemini.usage, gemini.tokensUsed], ['G', { input: 7, output: 5, reasoning: 3 }, 12]);
    assert.match(seen.at(-1)!.url, /gemini-model:generateContent/);
    assert.deepEqual(seen.at(-1)!.body.generationConfig.thinkingConfig, { thinkingLevel: 'minimal' });
    assert.match((await ask('openai', 'ultra')).error!, /not allowed/);
    for (const [code, expected] of [
      [401, /refused the API key \(HTTP 401\)/],
      [404, /does not offer model \w+-model \(HTTP 404\)/],
      [429, /rate or quota limit \(HTTP 429\)/],
      [400, /refused the request \(HTTP 400\)/],
      [503, /problem on its side \(HTTP 503\)/],
    ] as const) {
      status = code;
      for (const provider of ['openai', 'gemini']) {
        const failed = await ask(provider, 'low');
        assert.match(failed.error!, expected, provider);
        assert.doesNotMatch(JSON.stringify(failed), /sk-secret/);
      }
    }
    status = 200;
    state.providers.openai.baseUrl = 'http://127.0.0.1:1/v1';
    assert.match((await ask('openai')).error!, /Could not reach provider openai/);
  } finally {
    stub.close();
  }
});

test('preview: the exact request and an input estimate that includes what the tool adds, without calling anything', () => {
  const dir = folder(),
    store = new WorkspaceStore(path.join(dir, 'data'));
  try {
    const a = '# Rules\n- Always ask before deleting a file.\n- Be brief.\n',
      b = '# Rules\n- Ask before deleting a file unless told to clean up.\n- Be brief.\n';
    const left = { kind: 'text' as const, text: a },
      right = { kind: 'text' as const, text: b },
      hash = (s: typeof left) => store.comparisonSource(s).provenance.contentHash;
    const request = {
      contractVersion: 'm2-v1' as const,
      workspaceId: '',
      operation: 'meaning' as const,
      selections: [],
      provider: 'codex-cli',
      model: 'gpt-6.2-sol',
      effort: 'low',
      diff: { left, right, leftHash: hash(left), rightHash: hash(right), factIds: differences(a, b).map(d => d.id) },
    };
    const sent = previewOperation(store, request);
    assert.match(sent.system, /^Return JSON only/);
    assert.ok(sent.content.includes('unless told to clean up'));
    assert.equal(sent.inputTokens, estimateTokens(sent.system) + estimateTokens(sent.content) + OVERHEAD['codex-cli']);
    assert.equal(
      previewOperation(store, { ...request, provider: 'anthropic' }).inputTokens,
      sent.inputTokens - OVERHEAD['codex-cli'],
    );
    assert.throws(() => previewOperation(store, { ...request, effort: 'ultra' }), /reasoning/);
    // The command a tool would run, for the Technical view: no prompt in it, the app's instructions in a file.
    assert.match(sent.command!.line, /^codex exec .*gpt-6\.2-sol.*model_instructions_file=system\.md -$/);
    assert.equal(sent.command!.systemFile, 'system.md');
    assert.equal(sent.command!.stdin, 'text');
    assert.ok(!sent.command!.line.includes('unless told'));
    assert.equal(previewOperation(store, { ...request, provider: 'anthropic' }).command, undefined);
    // A stricter pairing lists the reworded rule as lost and added; the server numbers the list with the same threshold.
    const strict = differences(a, b, 0.9);
    assert.deepEqual(
      strict.map(d => d.kind),
      ['lost', 'added'],
    );
    const paired = previewOperation(store, {
      ...request,
      diff: { ...request.diff, factIds: strict.map(d => d.id), pairing: 0.9 },
    });
    assert.deepEqual(
      JSON.parse(paired.content).source.differences.map((d: any) => d.kind),
      ['lost', 'added'],
    );
    assert.throws(
      () => previewOperation(store, { ...request, diff: { ...request.diff, pairing: 0.95 } }),
      /Ngưỡng ghép câu/,
    );
    assert.throws(
      () => previewOperation(store, { ...request, diff: { ...request.diff, joined: [[1]] as any } }),
      /câu đã ghép/,
    );
    assert.doesNotThrow(() => previewOperation(store, { ...request, diff: { ...request.diff, joined: [[1, 1]] } }));
  } finally {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('settings from before 0.4: retired default models move to the everyday ones, models a person chose stay, and the connection test thinks at the lowest level', async () => {
  const dir = folder(),
    file = path.join(dir, 'db.json'),
    seen: any[] = [];
  const stub = http
    .createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      seen.push(JSON.parse(body));
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
    })
    .listen(0, '127.0.0.1');
  await once(stub, 'listening');
  const p = (id: string, defaultModel: string, extra = {}) => ({
    id,
    name: 'old name',
    enabled: false,
    apiKey: '',
    baseUrl: '',
    defaultModel,
    ...extra,
  });
  fs.writeFileSync(
    file,
    JSON.stringify({
      aiState: {
        providers: {
          gemini: p('gemini', 'gemini-3.5-flash'),
          openai: p('openai', 'gpt-4o', {
            enabled: true,
            apiKey: 'k',
            baseUrl: `http://127.0.0.1:${(stub.address() as any).port}/v1`,
          }),
          anthropic: p('anthropic', 'my-claude'),
          'claude-cli': p('claude-cli', 'default'),
          'codex-cli': p('codex-cli', 'my-codex'),
        },
      },
    }),
  );
  Object.assign(process.env, {
    PROMPT_MANAGER_DB_PATH: file,
    PROMPT_MANAGER_WORKSPACE_DATA: path.join(dir, 'data'),
    PROMPT_MANAGER_NO_LISTEN: '1',
  });
  const { app, localWorkspaceApi } = await import('../server');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    const { providers } = (await (await fetch(`${url}/api/ai/state`)).json()) as any;
    assert.deepEqual(
      Object.fromEntries(
        ['gemini', 'openai', 'anthropic', 'claude-cli', 'codex-cli', 'agy-cli', 'gemini-cli'].map(id => [
          id,
          providers[id].defaultModel,
        ]),
      ),
      {
        gemini: 'gemini-helium',
        openai: 'gpt-6.2-sol',
        anthropic: 'my-claude',
        'claude-cli': 'claude-sonnet-5-6',
        'codex-cli': 'my-codex',
        'agy-cli': 'gemini-helium',
        'gemini-cli': 'default',
      },
    );
    assert.deepEqual(
      [providers['gemini-cli'].name, providers['agy-cli'].name, providers['agy-cli'].enabled],
      ['Gemini CLI (Workspace)', 'Antigravity (agy)', false],
    );
    const tested = (await (
      await fetch(`${url}/api/ai/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: 'openai' }),
      })
    ).json()) as any;
    assert.equal(tested.success, true);
    assert.deepEqual(
      [seen.at(-1).model, seen.at(-1).reasoning_effort, seen.at(-1).max_tokens, seen.at(-1).temperature],
      ['gpt-6.2-sol', 'low', undefined, undefined],
    );
  } finally {
    server.close();
    stub.close();
    localWorkspaceApi.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('Codex runs in its own home: the person’s sign-in by hard link, none of their instructions or skills', async () => {
  const dir = folder(),
    personal = path.join(dir, 'personal'),
    skills = path.join(dir, 'agents-skills'),
    home = path.join(dir, 'data', 'codex-home');
  const saved = { PATH: process.env.PATH, CODEX_HOME: process.env.CODEX_HOME, DB: process.env.PROMPT_MANAGER_DB_PATH };
  const id = (file: string) => {
    const s = fs.statSync(file, { bigint: true });
    return `${s.dev}:${s.ino}`;
  };
  try {
    fs.mkdirSync(personal);
    fs.writeFileSync(path.join(personal, 'AGENTS.md'), 'Always answer in Vietnamese.');
    assert.equal(
      codexHome(personal, skills, home),
      undefined,
      'no sign-in file: the call keeps the person’s home with --ignore-user-config',
    );
    fs.writeFileSync(path.join(personal, 'auth.json'), '{"tokens":"first"}');
    for (const name of ['writing', 'debugging', 'no-skill-file', '.system']) {
      fs.mkdirSync(path.join(skills, name), { recursive: true });
      if (name !== 'no-skill-file') fs.writeFileSync(path.join(skills, name, 'SKILL.md'), '---\nname: x\n---\n');
    }
    assert.deepEqual(codexHome(personal, skills, home), { CODEX_HOME: home });
    assert.deepEqual(fs.readdirSync(home).sort(), ['auth.json', 'config.toml', 'rules']);
    assert.deepEqual(
      fs
        .readFileSync(path.join(home, 'rules', 'default.rules'), 'utf8')
        .split('\n')
        .filter(line => line.startsWith('prefix_rule')),
      ['Get-Content', 'Get-ChildItem', 'Select-String'].map(
        command => `prefix_rule(pattern=["${command}"], decision="allow")`,
      ),
    );
    assert.equal(id(path.join(home, 'auth.json')), id(path.join(personal, 'auth.json')));
    const config = fs.readFileSync(path.join(home, 'config.toml'), 'utf8');
    assert.match(config, /\[skills\.bundled\]\nenabled = false/);
    assert.match(config, /\[features\]\napps = false\nplugins = false\n/);
    assert.deepEqual(
      [...config.matchAll(/^path = (.*)$/gm)].map(m => JSON.parse(m[1])),
      ['debugging', 'writing'].map(name => path.join(skills, name, 'SKILL.md')),
    );
    assert.equal(config.split('[[skills.config]]').length - 1, 2);
    // A new sign-in can replace the file; the next call links the new one.
    fs.writeFileSync(path.join(personal, 'auth.json.new'), '{"tokens":"second"}');
    fs.renameSync(path.join(personal, 'auth.json.new'), path.join(personal, 'auth.json'));
    codexHome(personal, skills, home);
    assert.equal(fs.readFileSync(path.join(home, 'auth.json'), 'utf8'), '{"tokens":"second"}');
    assert.equal(id(path.join(home, 'auth.json')), id(path.join(personal, 'auth.json')));

    // The call itself: Codex gets that home and reads its config.toml, so --ignore-user-config goes.
    const bin = path.join(dir, 'bin');
    process.env.PATH = `${bin}${path.delimiter}${saved.PATH}`;
    process.env.CODEX_HOME = personal;
    process.env.PROMPT_MANAGER_DB_PATH = path.join(dir, 'data', 'db.json');
    fakeCli(
      bin,
      'codex',
      `console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ args, home: process.env.CODEX_HOME }) } }));`,
    );
    const result = await callCli('codex-cli', 'default', 'x');
    assert.equal(result.success, true, result.error);
    const seen = JSON.parse(result.text);
    assert.equal(seen.home, home);
    assert.equal(seen.args.includes('--ignore-user-config'), false);
    const shown = cliCommand('codex-cli', 'default');
    assert.doesNotMatch(shown.line, /--ignore-user-config/);
    assert.deepEqual(shown.env, ['CODEX_HOME']);
    fs.rmSync(path.join(personal, 'auth.json'));
    assert.ok(JSON.parse((await callCli('codex-cli', 'default', 'x')).text).args.includes('--ignore-user-config'));
    assert.match(cliCommand('codex-cli', 'default').line, /--ignore-user-config/);
  } finally {
    for (const [key, value] of [
      ['PATH', saved.PATH],
      ['CODEX_HOME', saved.CODEX_HOME],
      ['PROMPT_MANAGER_DB_PATH', saved.DB],
    ] as const)
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
