import express from 'express';
import type { RequestHandler, ErrorRequestHandler } from 'express';
import path from 'node:path';
import { createJsonStore } from './backend/persistence';
import { publicAIState, runText } from './backend/execution';
import { localModels } from './backend/local-models';
import { workspaceApi } from './backend/workspace-api';
import { applyUpdate, checkUpdates } from './backend/updates';
import type { AIIntegrationState, AIProviderConfig } from './src/types';
import { familyOf, instant, routeOf } from './src/agents';

export const app = express();
// Binding to loopback does not stop DNS rebinding: a hostile page can still reach this server under its own hostname.
app.use((req, res, next) => {
  const host = req.headers.host || '',
    desktopPort = process.env.PROMPT_MANAGER_PORT;
  const allowed = desktopPort
    ? host === `127.0.0.1:${desktopPort}`
    : /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host);
  if (!allowed || (req.headers.origin && req.headers.origin.toLowerCase() !== `http://${host.toLowerCase()}`)) {
    res.status(403).json({ error: 'Không cho phép origin này.' });
    return;
  }
  if (desktopPort && process.env.NODE_ENV === 'production')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'self'",
    );
  // A plugin frame may move only within this server: the page's frame-src governs every move of a frame it holds.
  else res.setHeader('Content-Security-Policy', "frame-src 'self'; object-src 'none'");
  next();
});
const asyncRoute =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
export const localWorkspaceApi = workspaceApi(() => readDb().aiState!);
app.use('/api/local', localWorkspaceApi);
app.use(express.json({ limit: '16mb' }));
const PORT = 3000;
const DB_PATH = process.env.PROMPT_MANAGER_DB_PATH || path.join(process.cwd(), 'data', 'db.json');

const SEED_AI_STATE: AIIntegrationState = {
  models: '0.4',
  providers: {
    gemini: {
      id: 'gemini',
      name: 'Google Gemini',
      enabled: true,
      apiKey: process.env.GEMINI_API_KEY || '',
      baseUrl: '',
      defaultModel: 'gemini-helium',
    },
    openai: {
      id: 'openai',
      name: 'OpenAI GPT',
      enabled: false,
      apiKey: '',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-6.2-sol',
    },
    anthropic: {
      id: 'anthropic',
      name: 'Anthropic Claude',
      enabled: false,
      apiKey: '',
      baseUrl: 'https://api.anthropic.com/v1',
      defaultModel: 'claude-sonnet-5-6',
    },
    openrouter: {
      id: 'openrouter',
      name: 'OpenRouter',
      enabled: false,
      apiKey: '',
      baseUrl: 'https://openrouter.ai/api/v1',
      defaultModel: 'meta-llama/llama-3-8b-instruct',
    },
    lmstudio: {
      id: 'lmstudio',
      name: 'LM Studio',
      enabled: false,
      apiKey: 'not-needed',
      baseUrl: 'http://localhost:1234/v1',
      defaultModel: 'local-model',
    },
    ollama: {
      id: 'ollama',
      name: 'Ollama',
      enabled: false,
      apiKey: 'not-needed',
      baseUrl: 'http://localhost:11434/v1',
      defaultModel: 'llama3',
    },
    custom: {
      id: 'custom',
      name: 'Custom API Endpoint',
      enabled: false,
      apiKey: '',
      baseUrl: '',
      defaultModel: 'custom-model',
    },
    ...Object.fromEntries(
      [
        ['claude-cli', 'Claude Code', 'claude-sonnet-5-6'],
        ['codex-cli', 'Codex CLI', 'gpt-6.2-sol'],
        ['agy-cli', 'Antigravity (agy)', 'gemini-helium'],
        ['gemini-cli', 'Gemini CLI (Workspace)', 'default'],
      ].map(([id, name, defaultModel]) => [
        id,
        { id, name, enabled: false, apiKey: 'not-needed', baseUrl: '', defaultModel },
      ]),
    ),
  },
};

/** Provider settings. A file from before 0.2 also holds the old prompt library, which is written back as found so that such a file is not taken for a damaged one. */
interface AppData {
  aiState?: AIIntegrationState;
  prompts?: { id: string; versions: unknown[] }[];
  [other: string]: unknown;
}
const store = createJsonStore<AppData>(
  DB_PATH,
  () => ({ aiState: structuredClone(SEED_AI_STATE) }),
  (value): value is AppData => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const { aiState, prompts } = value as AppData;
    return (
      Boolean(aiState || prompts) &&
      (aiState === undefined || Boolean(aiState?.providers && typeof aiState.providers === 'object')) &&
      (prompts === undefined ||
        (Array.isArray(prompts) && prompts.every(p => p && typeof p.id === 'string' && Array.isArray(p.versions))))
    );
  },
);
function readDb(): AppData {
  const db = store.read();
  db.aiState ??= structuredClone(SEED_AI_STATE);
  // Providers added in a later version of the app, names it gives them, and models it chose before 0.4 that are now retired or not the everyday one.
  // Once, so that a person can still choose such a model afterwards.
  const before04: Record<string, string[]> =
    db.aiState.models === '0.4'
      ? {}
      : {
          gemini: ['gemini-3.5-flash'],
          openai: ['gpt-4o'],
          anthropic: [''],
          'claude-cli': ['default'],
          'codex-cli': ['default'],
        };
  for (const [id, provider] of Object.entries(SEED_AI_STATE.providers)) {
    const stored = (db.aiState.providers[id] ??= structuredClone(provider));
    stored.name = provider.name;
    if (before04[id]?.includes(stored.defaultModel)) stored.defaultModel = provider.defaultModel;
  }
  db.aiState.models = '0.4';
  return db;
}

/** The folder this app runs from, for update checks. Unset, there is nothing to update. */
let updateSource: string | undefined,
  updating = false;
app.get(
  '/api/update',
  asyncRoute(async (req, res) => {
    res.json(await checkUpdates(updateSource, req.query.fetch === '1'));
  }),
);
app.post(
  '/api/update',
  asyncRoute(async (_req, res) => {
    if (updating) {
      res.status(409).json({ error: 'Đang cập nhật; hãy đợi.' });
      return;
    }
    updating = true;
    try {
      res.json(await applyUpdate(updateSource));
    } finally {
      updating = false;
    }
  }),
);
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    hasApiKey: Object.values(publicAIState(readDb().aiState!).providers).some(p => p.enabled && p.hasApiKey),
  });
});

// AI Provider Integration Endpoints
app.get('/api/ai/state', (req, res) => {
  const db = readDb();
  res.json(publicAIState(db.aiState!));
});

app.post('/api/ai/state', (req, res) => {
  const { providers } = req.body;
  const db = readDb();
  if (providers) {
    for (const [id, incoming] of Object.entries(providers) as [string, Partial<AIProviderConfig>][]) {
      const existing = db.aiState!.providers[id];
      if (!existing) continue;
      for (const field of ['enabled', 'baseUrl', 'defaultModel'] as const) {
        if (incoming[field] !== undefined) (existing as any)[field] = incoming[field];
      }
      // Blank or absent means keep the stored key; a replacement is write-only.
      if (typeof incoming.apiKey === 'string' && incoming.apiKey.trim()) existing.apiKey = incoming.apiKey.trim();
    }
  }
  store.write(db);
  res.json({ message: 'AI State updated successfully', aiState: publicAIState(db.aiState!) });
});

// Models of Ollama and LM Studio on this computer. Asked each time, since a model can be pulled or loaded at any moment.
app.get(
  '/api/ai/local-models',
  asyncRoute(async (_req, res) => {
    res.json(await localModels(readDb().aiState!));
  }),
);

app.post(
  '/api/ai/test',
  asyncRoute(async (req, res) => {
    const { providerId, apiKey, baseUrl, modelName } = req.body;
    const state = readDb().aiState!;
    const existing = state.providers[providerId];
    if (!existing) {
      res.status(400).json({ success: false, message: 'Unsupported provider.' });
      return;
    }
    state.providers[providerId] = {
      ...existing,
      apiKey: apiKey || existing.apiKey,
      baseUrl: baseUrl ?? existing.baseUrl,
      defaultModel: modelName || existing.defaultModel,
    };
    // Agents with reasoning get their lowest level and room to think; a five-token limit would cut them off.
    const model = modelName || existing.defaultModel,
      family = familyOf(providerId),
      effort = family && instant(family, routeOf(providerId)!, model);
    const result = await runText(
      {
        provider: providerId,
        model,
        text: "Respond with exactly the word 'OK'",
        ...(effort ? { effort } : { maxOutputTokens: 5, temperature: 0 }),
      },
      state,
    );
    res
      .status(result.success ? 200 : 400)
      .json({ success: result.success, message: result.success ? 'Provider connection verified.' : result.error });
  }),
);

// One prompt, one answer. The text goes to the chosen provider as it is and the answer is not stored.
app.post(
  '/api/ai/run',
  asyncRoute(async (req, res) => {
    const { provider, model, text } = req.body ?? {};
    if (
      typeof provider !== 'string' ||
      !provider ||
      typeof model !== 'string' ||
      typeof text !== 'string' ||
      !text.trim()
    ) {
      res.status(400).json({ error: 'Cần prompt, provider và model để chạy thử.' });
      return;
    }
    res.json(await runText({ provider, model, text }, readDb().aiState!));
  }),
);

const apiError: ErrorRequestHandler = (error, req, res, next) => {
  const message =
    error instanceof Error && /^(Database |Refusing invalid database)/.test(error.message)
      ? error.message
      : 'Request failed; changes were not confirmed.';
  if (res.headersSent) next(error);
  else res.status(500).json({ error: message });
};
app.use('/api', apiError);

// Vite dev server mounting or build asset hosting
/** source: the folder of this app, which update checks look at. Left out, the app does not offer updates. */
export async function startServer(options: { port?: number; distPath?: string; source?: string } = {}) {
  updateSource = options.source;
  let vite: import('vite').ViteDevServer | undefined;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = options.distPath || path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = await new Promise<import('node:http').Server>((resolve, reject) => {
    const listening = app.listen(options.port ?? PORT, '127.0.0.1', () => resolve(listening));
    listening.once('error', reject);
  }).catch(async error => {
    localWorkspaceApi.close();
    await vite?.close();
    throw error;
  });
  server.on('close', () => {
    localWorkspaceApi.close();
    void vite?.close();
  });
  console.log(
    `[Capability-PromptManager Server] Booted successfully on http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`,
  );
  return server;
}

if (process.env.PROMPT_MANAGER_NO_LISTEN !== '1') {
  startServer({ source: process.cwd() }).catch(() => {
    console.error('Server startup failed.');
    process.exitCode = 1;
  });
}
