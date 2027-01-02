import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { callProvider } from '../backend/execution';
import { contextFor, localModels } from '../backend/local-models';
import { fits, modelDetails } from '../src/local-ai';

/** A stand-in for Ollama or LM Studio: routes answer as the real servers do; every request is kept. */
async function fake(routes: Record<string, (body: any) => unknown>) {
  const seen: { url: string; body: any }[] = [];
  const server = http.createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    const body = text ? JSON.parse(text) : undefined,
      route = routes[`${req.method} ${req.url}`];
    seen.push({ url: `${req.method} ${req.url}`, body });
    if (!route) {
      res.statusCode = 404;
      res.end('{}');
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(route(body)));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/v1`;
  return { url, seen, close: () => new Promise<void>(r => server.close(() => r())) };
}
const state = (id: string, baseUrl: string) => ({
  providers: { [id]: { id, name: id, enabled: true, apiKey: 'not-needed', baseUrl, defaultModel: 'x' } },
});
const closed = 'http://127.0.0.1:9/v1';

test('local models: Ollama with size, parameters, quantisation and context; LM Studio loaded or not; a server that is off', async () => {
  const ollama = await fake({
    'GET /api/tags': () => ({
      models: [
        {
          name: 'qwen3:4b',
          size: 2_500_000_000,
          details: { family: 'qwen3', parameter_size: '4.0B', quantization_level: 'Q4_K_M' },
        },
        { name: 'nomic-embed-text:latest', size: 3e8, details: { family: 'nomic-bert' } },
      ],
    }),
    'POST /api/show': body => ({
      model_info: { 'general.architecture': 'qwen3', [`${body.model.split(':')[0]}.context_length`]: 40960 },
    }),
  });
  const lmstudio = await fake({
    'GET /api/v0/models': () => ({
      data: [
        {
          id: 'gemma-3-4b',
          type: 'vlm',
          state: 'loaded',
          loaded_context_length: 8192,
          max_context_length: 131072,
          quantization: 'Q4_0',
        },
        { id: 'text-embedding-nomic', type: 'embeddings' },
        { id: 'phi-4', type: 'llm', state: 'not-loaded', max_context_length: 16384 },
      ],
    }),
  });
  try {
    const found = await localModels({
      providers: { ...state('ollama', ollama.url).providers, ...state('lmstudio', lmstudio.url).providers },
    });
    assert.deepEqual(found.ollama, {
      running: true,
      models: [{ id: 'qwen3:4b', size: 2.5e9, parameters: '4.0B', quantization: 'Q4_K_M', context: 40960 }],
    });
    assert.deepEqual(
      found.lmstudio.models.map(m => [m.id, m.loaded, m.context]),
      [
        ['gemma-3-4b', true, 8192],
        ['phi-4', false, 16384],
      ],
    );
    assert.deepEqual(
      await localModels({
        providers: { ...state('ollama', closed).providers, ...state('lmstudio', closed).providers },
      }),
      { ollama: { running: false, models: [] }, lmstudio: { running: false, models: [] } },
    );
    assert.equal(modelDetails(found.ollama.models[0], String), '2.5 GB · 4.0B · Q4_K_M · 40k');
  } finally {
    await ollama.close();
    await lmstudio.close();
  }
});

test('Ollama: the native route with the context the request needs, usage reported, a request too long refused before it is sent', async () => {
  const ollama = await fake({
    'POST /api/show': () => ({ model_info: { 'llama.context_length': 16384 } }),
    'POST /api/chat': body => ({
      model: body.model,
      message: { role: 'assistant', content: '{"items":[]}' },
      done_reason: body.messages.at(-1).content.includes('long answer') ? 'length' : 'stop',
      prompt_eval_count: 120,
      eval_count: 9,
    }),
  });
  try {
    const result = await callProvider(
      {
        modelConfig: { provider: 'ollama', modelName: 'llama3.2:3b', temperature: 0 },
        systemInstruction: 'Answer in JSON.',
      },
      'Compare these.',
      state('ollama', ollama.url),
    );
    assert.deepEqual(
      [result.success, result.text, result.usage, result.tokensUsed, result.truncated],
      [true, '{"items":[]}', { input: 120, output: 9 }, 129, false],
    );
    const sent = ollama.seen.find(s => s.url === 'POST /api/chat')!.body;
    assert.deepEqual(
      [sent.stream, sent.options, sent.messages.map((m: any) => m.role)],
      [false, { num_ctx: 8192, num_predict: 4096, temperature: 0 }, ['system', 'user']],
    );
    assert.equal(
      (
        await callProvider(
          { modelConfig: { provider: 'ollama', modelName: 'llama3.2:3b' } },
          'a long answer',
          state('ollama', ollama.url),
        )
      ).truncated,
      true,
    );
    // About 12,000 tokens of text: more than the room 16k leaves after the answer is not sent.
    const calls = ollama.seen.length,
      long = await callProvider(
        { modelConfig: { provider: 'ollama', modelName: 'llama3.2:3b' } },
        'word '.repeat(12000),
        state('ollama', ollama.url),
      );
    assert.match(
      long.error!,
      /^Model llama3\.2:3b on Ollama holds 16384 tokens; this request needs about 1\d{4}\. Send fewer differences/,
    );
    assert.equal(ollama.seen.length, calls);
    assert.equal(contextFor(9000, 16384), 10240);
    assert.equal(contextFor(30000, 16384), 16384);
    assert.equal(contextFor(100), 8192);
    assert.ok(fits(4000, 8192) && !fits(4097, 8192) && fits(99999));
  } finally {
    await ollama.close();
  }
  assert.equal(
    (await callProvider({ modelConfig: { provider: 'ollama', modelName: 'm' } }, 'x', state('ollama', closed))).error,
    'Could not reach Ollama on this computer. Open it and start its server, then try again.',
  );
});

test('LM Studio: the OpenAI-compatible route, checked against the context the model was loaded with', async () => {
  const lmstudio = await fake({
    'GET /api/v0/models/gemma-3-4b': () => ({
      id: 'gemma-3-4b',
      state: 'loaded',
      loaded_context_length: 4096,
      max_context_length: 131072,
    }),
    'POST /v1/chat/completions': () => ({
      model: 'gemma-3-4b',
      choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 7, completion_tokens: 1 },
    }),
  });
  try {
    const ok = await callProvider(
      { modelConfig: { provider: 'lmstudio', modelName: 'gemma-3-4b', maxOutputTokens: 5 } },
      'Say OK',
      state('lmstudio', lmstudio.url),
    );
    assert.deepEqual([ok.success, ok.text, ok.usage?.input], [true, 'OK', 7]);
    const long = await callProvider(
      { modelConfig: { provider: 'lmstudio', modelName: 'gemma-3-4b' } },
      'Say OK',
      state('lmstudio', lmstudio.url),
    );
    assert.match(long.error!, /holds 4096 tokens; this request needs about 4\d{3}/);
  } finally {
    await lmstudio.close();
  }
});
