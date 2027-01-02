// Models served on this computer by Ollama or LM Studio. Nothing here leaves the computer while their address is localhost.
import type { AIIntegrationState } from '../src/types';
import type { LocalModel, LocalServers } from '../src/local-ai';

export const LOCAL_PROVIDERS = ['ollama', 'lmstudio'] as const;
export const LOCAL_DEFAULTS: Record<string, string> = {
  ollama: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
};
const LIST_TIMEOUT = 2500;
/** The server's own address, without the /v1 of its OpenAI-compatible routes. */
export const rootOf = (baseUrl: string) => baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');
const base = (provider: string, state?: AIIntegrationState) =>
  state?.providers[provider]?.baseUrl || LOCAL_DEFAULTS[provider];

async function json(url: string, init?: RequestInit, timeout = LIST_TIMEOUT): Promise<any> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
const bytes = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined);
const count = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : undefined);

/** Ollama lists what is downloaded, with size, parameter count and quantisation. */
async function ollama(root: string): Promise<LocalModel[]> {
  const data = await json(`${root}/api/tags`);
  const models = (Array.isArray(data?.models) ? data.models : []).filter(
    (m: any) => typeof m?.name === 'string' && !/embed/i.test(`${m.name} ${m.details?.family || ''}`),
  );
  return Promise.all(
    models.map(async (m: any) => ({
      id: m.name,
      size: bytes(m.size),
      parameters: typeof m.details?.parameter_size === 'string' ? m.details.parameter_size : undefined,
      quantization: typeof m.details?.quantization_level === 'string' ? m.details.quantization_level : undefined,
      context: await ollamaContext(root, m.name),
    })),
  );
}
/** LM Studio lists every model it has, loaded or not, with the context it was loaded with. Older versions only answer the OpenAI route. */
async function lmstudio(root: string, baseUrl: string): Promise<LocalModel[]> {
  try {
    const data = await json(`${root}/api/v0/models`);
    return (Array.isArray(data?.data) ? data.data : [])
      .filter((m: any) => typeof m?.id === 'string' && m.type !== 'embeddings')
      .map((m: any) => ({
        id: m.id,
        loaded: m.state === 'loaded',
        context: count(m.loaded_context_length) || count(m.max_context_length),
        quantization: typeof m.quantization === 'string' ? m.quantization : undefined,
      }));
  } catch {
    const data = await json(`${baseUrl.replace(/\/+$/, '')}/models`);
    return (Array.isArray(data?.data) ? data.data : [])
      .filter((m: any) => typeof m?.id === 'string' && !/embed/i.test(m.id))
      .map((m: any) => ({ id: m.id }));
  }
}
/** Which local servers answer, and their models. A server that does not answer is listed as not running. */
export async function localModels(state?: AIIntegrationState): Promise<LocalServers> {
  const found = await Promise.all(
    LOCAL_PROVIDERS.map(async id => {
      const baseUrl = base(id, state),
        root = rootOf(baseUrl);
      try {
        return [
          id,
          { running: true, models: id === 'ollama' ? await ollama(root) : await lmstudio(root, baseUrl) },
        ] as const;
      } catch {
        return [id, { running: false, models: [] }] as const;
      }
    }),
  );
  return Object.fromEntries(found) as LocalServers;
}

const contexts = new Map<string, number>();
/** The longest context a model takes, from Ollama's description of it. Kept while the app runs. */
export async function ollamaContext(root: string, model: string) {
  const key = `${root} ${model}`;
  if (!contexts.has(key)) {
    try {
      const info =
        (
          await json(
            `${root}/api/show`,
            { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model }) },
            5000,
          )
        )?.model_info || {};
      const length = Object.entries(info).find(([k]) => k.endsWith('.context_length'))?.[1];
      if (typeof length === 'number' && length > 0) contexts.set(key, length);
    } catch {
      return undefined;
    }
  }
  return contexts.get(key);
}
/** The context LM Studio loaded the model with, or the longest it takes when it is not loaded. */
export async function lmstudioContext(root: string, model: string) {
  try {
    const m = await json(`${root}/api/v0/models/${encodeURIComponent(model)}`);
    return count(m?.loaded_context_length) || count(m?.max_context_length);
  } catch {
    return undefined;
  }
}
/** Ollama uses a short context unless told otherwise and drops what does not fit, without saying so. The request asks for what it needs, rounded up. */
export function contextFor(need: number, longest?: number) {
  const wanted = Math.max(8192, Math.ceil(need / 2048) * 2048);
  return longest ? Math.min(wanted, longest) : wanted;
}
