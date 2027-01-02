import { GoogleGenAI } from '@google/genai';
import { callCli, findCli, isCli } from './cli-provider';
import { EFFORTS } from './cli-provider';
import { contextFor, LOCAL_DEFAULTS, lmstudioContext, ollamaContext, rootOf } from './local-models';
import { estimateTokens } from '../src/agents';
import type { AIIntegrationState, ModelConfig } from '../src/types';

export interface Usage {
  input?: number;
  output?: number;
  reasoning?: number;
}
export interface ProviderResult {
  text: string;
  success: boolean;
  error?: string;
  tokensUsed?: number;
  /** Tokens by kind, when the provider reports them. Reasoning is part of output. */
  usage?: Usage;
  actualModel?: string;
  /** The model stopped at its output-token limit, so text is incomplete. */
  truncated?: boolean;
}

// Thinking counts toward the limit on these providers; small local/OpenAI-compatible models reject a large one.
/** Room for the answer and, where the model reasons, its thinking. OpenAI gets it only with a level, since older models allow 4096. */
export const outputLimit = (provider: string, effort?: string) =>
  ['anthropic', 'gemini'].includes(provider) || (provider === 'openai' && !!effort) ? 16000 : 4096;
export const TRUNCATED_ERROR = 'Model dừng vì hết giới hạn token đầu ra; kết quả chưa đủ. Hãy chọn vùng nhỏ hơn.';

export function publicAIState(state: AIIntegrationState): AIIntegrationState {
  return {
    providers: Object.fromEntries(
      Object.entries(state.providers).map(([id, config]) => {
        const { apiKey, ...settings } = config;
        return [
          id,
          {
            ...settings,
            ...(isCli(id) ? { installed: !!findCli(id) } : {}),
            hasApiKey:
              Boolean(apiKey && apiKey !== 'not-needed') || (id === 'gemini' && Boolean(process.env.GEMINI_API_KEY)),
          },
        ];
      }),
    ),
  };
}

/** What an HTTP status from a provider means for the person. Provider bodies are never forwarded: they can echo credentials or request headers. */
export function statusError(provider: string, status: number, model: string) {
  if (status === 401 || status === 403)
    return `Provider ${provider} refused the API key (HTTP ${status}). Check the key and its permissions in Settings.`;
  if (status === 404) return `Provider ${provider} does not offer model ${model} (HTTP 404). Choose another model.`;
  if (status === 429)
    return `Provider ${provider} reached a rate or quota limit (HTTP 429). Try again later, or check the plan of the key.`;
  if (status === 400 || status === 422)
    return `Provider ${provider} refused the request (HTTP ${status}). The model or one of its settings, such as the reasoning level, may not fit.`;
  if (status >= 500) return `Provider ${provider} has a problem on its side (HTTP ${status}). Try again later.`;
  return `Provider ${provider} returned HTTP ${status}.`;
}
const TIMEOUT = 180000;
/** A model on this computer can be slow, above all without a graphics card. */
const LOCAL_TIMEOUT = 600000;
const LOCAL_NAMES: Record<string, string> = { ollama: 'Ollama', lmstudio: 'LM Studio' };
const failed = (provider: string, error: unknown, wait = TIMEOUT) =>
  (error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError'
    ? `Provider ${provider} did not answer within ${wait / 1000} seconds.`
    : LOCAL_NAMES[provider]
      ? `Could not reach ${LOCAL_NAMES[provider]} on this computer. Open it and start its server, then try again.`
      : `Could not reach provider ${provider}. Check the network and the base URL.`;
// Do not forward provider bodies/errors: they can echo credentials or request headers.
export async function callProvider(
  version: { modelConfig: ModelConfig; systemInstruction?: string },
  content: string,
  state?: AIIntegrationState,
  /** Stops the request when the person stops the run. */
  signal?: AbortSignal,
): Promise<ProviderResult> {
  const wait = (ms: number) => (signal ? AbortSignal.any([AbortSignal.timeout(ms), signal]) : AbortSignal.timeout(ms));
  const config = version.modelConfig;
  const provider = config.provider || 'gemini';
  const settings = state?.providers[provider];
  const fail = (error: string): ProviderResult => ({ text: '', success: false, error });
  if (settings?.enabled === false) return fail(`Provider ${provider} is disabled.`);
  if (config.effort && !EFFORTS.includes(config.effort))
    return fail(`Reasoning level ${config.effort} is not allowed.`);
  if (isCli(provider))
    return callCli(
      provider,
      config.modelName || settings?.defaultModel || 'default',
      content,
      undefined,
      config.effort,
      version.systemInstruction,
    );
  const key = settings?.apiKey || (provider === 'gemini' ? process.env.GEMINI_API_KEY : '');
  if (!['lmstudio', 'ollama'].includes(provider) && (!key || key === 'not-needed')) {
    return fail(`API key for ${provider} is not configured.`);
  }
  const model = config.modelName || settings?.defaultModel;
  if (!model) return fail(`Model for ${provider} is not configured.`);
  try {
    if (provider === 'gemini') {
      const ai = new GoogleGenAI({
        apiKey: key!,
        httpOptions: { timeout: TIMEOUT, ...(settings?.baseUrl ? { baseUrl: settings.baseUrl } : {}) },
      });
      // Current Gemini models take a thinking level; a thinking budget is refused.
      const request = {
        model,
        contents: content,
        config: {
          systemInstruction: version.systemInstruction || undefined,
          temperature: config.temperature,
          maxOutputTokens: config.maxOutputTokens,
          topP: config.topP,
          ...(config.effort ? { thinkingConfig: { thinkingLevel: config.effort as any } } : {}),
          ...(signal ? { abortSignal: signal } : {}),
        },
      };
      let result;
      try {
        result = await ai.models.generateContent(request);
      } catch (error) {
        const status = (error as { status?: unknown })?.status;
        return fail(typeof status === 'number' ? statusError(provider, status, model) : failed(provider, error));
      }
      if (typeof result.text !== 'string') return fail('Provider returned no text response.');
      const meta = result.usageMetadata,
        thoughts = meta?.thoughtsTokenCount || 0;
      return {
        text: result.text,
        success: true,
        tokensUsed: meta?.totalTokenCount,
        actualModel: result.modelVersion,
        usage: meta && {
          input: meta.promptTokenCount || 0,
          output: (meta.candidatesTokenCount || 0) + thoughts,
          reasoning: thoughts,
        },
        truncated: result.candidates?.[0]?.finishReason === 'MAX_TOKENS',
      };
    }
    if (LOCAL_NAMES[provider]) {
      // A request longer than the model's context is cut without a word, so it is refused here with the numbers.
      const root = rootOf(settings?.baseUrl || LOCAL_DEFAULTS[provider]),
        answer = config.maxOutputTokens ?? 4096;
      const need = estimateTokens(`${version.systemInstruction || ''}${content}`) + answer;
      const longest = provider === 'ollama' ? await ollamaContext(root, model) : await lmstudioContext(root, model);
      if (longest && need > longest)
        return fail(
          `Model ${model} on ${LOCAL_NAMES[provider]} holds ${longest} tokens; this request needs about ${need}. Send fewer differences in each call, or choose a model with a longer context.`,
        );
      if (provider === 'ollama') {
        // The native route, since the OpenAI-compatible one keeps Ollama's short default context.
        const response = await fetch(`${root}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: wait(LOCAL_TIMEOUT),
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              ...(version.systemInstruction ? [{ role: 'system', content: version.systemInstruction }] : []),
              { role: 'user', content },
            ],
            options: {
              num_ctx: contextFor(need, longest),
              num_predict: answer,
              ...(config.temperature !== undefined ? { temperature: config.temperature } : {}),
              ...(config.topP !== undefined ? { top_p: config.topP } : {}),
            },
          }),
        });
        if (!response.ok) return fail(statusError(provider, response.status, model));
        const data: any = await response.json(),
          text = data?.message?.content;
        if (typeof text !== 'string') return fail('Provider returned no text response.');
        const usage: Usage | undefined =
          typeof data.prompt_eval_count === 'number'
            ? { input: data.prompt_eval_count, output: typeof data.eval_count === 'number' ? data.eval_count : 0 }
            : undefined;
        return {
          text,
          success: true,
          usage,
          tokensUsed: usage && (usage.input || 0) + (usage.output || 0),
          actualModel: typeof data.model === 'string' ? data.model : undefined,
          truncated: data.done_reason === 'length',
        };
      }
    }
    const defaults: Record<string, string> = {
      openai: 'https://api.openai.com/v1',
      openrouter: 'https://openrouter.ai/api/v1',
      lmstudio: 'http://localhost:1234/v1',
      ollama: 'http://localhost:11434/v1',
      anthropic: 'https://api.anthropic.com/v1',
    };
    if (![...Object.keys(defaults), 'custom'].includes(provider)) return fail('Unsupported provider.');
    const baseUrl = settings?.baseUrl || defaults[provider];
    if (!baseUrl) return fail(`Base URL for ${provider} is not configured.`);
    const anthropic = provider === 'anthropic';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (anthropic) {
      headers['x-api-key'] = key!;
      headers['anthropic-version'] = '2023-06-01';
    } else if (key && key !== 'not-needed') headers.Authorization = `Bearer ${key}`;
    const messages = [
      ...(!anthropic && version.systemInstruction ? [{ role: 'system', content: version.systemInstruction }] : []),
      { role: 'user', content },
    ];
    // Reasoning models refuse sampling settings, and OpenAI ones take max_completion_tokens.
    const reasoning = !anthropic && !!config.effort;
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/${anthropic ? 'messages' : 'chat/completions'}`, {
      method: 'POST',
      headers,
      signal: wait(LOCAL_NAMES[provider] ? LOCAL_TIMEOUT : TIMEOUT),
      // Current Anthropic models reject sampling parameters with HTTP 400; thinking also counts toward max_tokens.
      body: JSON.stringify({
        model,
        messages,
        ...(anthropic
          ? {
              max_tokens: config.maxOutputTokens ?? 16000,
              system: version.systemInstruction || undefined,
              ...(config.effort ? { output_config: { effort: config.effort } } : {}),
            }
          : reasoning
            ? { max_completion_tokens: config.maxOutputTokens, reasoning_effort: config.effort }
            : { max_tokens: config.maxOutputTokens, temperature: config.temperature, top_p: config.topP }),
      }),
    });
    if (!response.ok) return fail(statusError(provider, response.status, model));
    const data: any = await response.json();
    if (anthropic && data.stop_reason === 'refusal') return fail('Provider anthropic declined this request.');
    const text = anthropic
      ? data.content
          ?.filter((part: any) => part.type === 'text')
          .map((part: any) => part.text)
          .join('')
      : data.choices?.[0]?.message?.content;
    if (typeof text !== 'string') return fail('Provider returned no text response.');
    const u = data.usage || {},
      number = (v: unknown) => (typeof v === 'number' ? v : 0);
    const usage: Usage | undefined = anthropic
      ? typeof u.input_tokens === 'number'
        ? {
            input: u.input_tokens + number(u.cache_creation_input_tokens) + number(u.cache_read_input_tokens),
            output: number(u.output_tokens),
          }
        : undefined
      : typeof u.prompt_tokens === 'number'
        ? {
            input: u.prompt_tokens,
            output: number(u.completion_tokens),
            reasoning: number(u.completion_tokens_details?.reasoning_tokens),
          }
        : undefined;
    const tokensUsed = usage ? (usage.input || 0) + (usage.output || 0) : u.total_tokens;
    return {
      text,
      success: true,
      tokensUsed,
      usage,
      actualModel: typeof data.model === 'string' ? data.model : undefined,
      truncated: anthropic ? data.stop_reason === 'max_tokens' : data.choices?.[0]?.finish_reason === 'length',
    };
  } catch (error) {
    return fail(failed(provider, error, LOCAL_NAMES[provider] ? LOCAL_TIMEOUT : TIMEOUT));
  }
}

/** Sends one text as a user message and measures the wait. */
export async function runText(
  {
    provider,
    model,
    text,
    temperature,
    maxOutputTokens,
    effort,
  }: { provider: string; model: string; text: string; temperature?: number; maxOutputTokens?: number; effort?: string },
  state: AIIntegrationState,
) {
  const start = performance.now(),
    result = await callProvider(
      { modelConfig: { provider, modelName: model, temperature, maxOutputTokens, effort } },
      text,
      state,
    );
  return { ...result, latencyMs: Math.round(performance.now() - start) };
}
