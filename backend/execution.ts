import { GoogleGenAI } from "@google/genai";
import { callCli, findCli, isCli } from "./cli-provider";
import type { AIIntegrationState, PromptVersion } from "../src/types";

export interface ProviderResult {
  text: string;
  success: boolean;
  error?: string;
  tokensUsed?: number;
  actualModel?: string;
  /** The model stopped at its output-token limit, so text is incomplete. */
  truncated?: boolean;
}

// Thinking counts toward the limit on these providers; small local/OpenAI-compatible models reject a large one.
export const outputLimit = (provider: string) => ['anthropic', 'gemini'].includes(provider) ? 16000 : 4096;
export const TRUNCATED_ERROR = 'Model dừng vì hết giới hạn token đầu ra; kết quả chưa đủ. Hãy chọn vùng nhỏ hơn.';

export function publicAIState(state: AIIntegrationState): AIIntegrationState {
  return { providers: Object.fromEntries(Object.entries(state.providers).map(([id, config]) => {
    const { apiKey, ...settings } = config;
    return [id, { ...settings, ...(isCli(id) ? { installed: !!findCli(id) } : {}), hasApiKey: Boolean(apiKey && apiKey !== "not-needed") ||
      (id === "gemini" && Boolean(process.env.GEMINI_API_KEY)) }];
  })) };
}

// Do not forward provider bodies/errors: they can echo credentials or request headers.
export async function callProvider(
  version: Pick<PromptVersion, 'modelConfig' | 'systemInstruction'>, content: string, state?: AIIntegrationState,
  onChunk?: (text: string) => void,
): Promise<ProviderResult> {
  const config = version.modelConfig;
  const provider = config.provider || "gemini";
  const settings = state?.providers[provider];
  const fail = (error: string): ProviderResult => ({ text: "", success: false, error });
  if (settings?.enabled === false) return fail(`Provider ${provider} is disabled.`);
  if (isCli(provider)) {
    const result = await callCli(provider, config.modelName || settings?.defaultModel || "default", version.systemInstruction ? `${version.systemInstruction}\n\n${content}` : content);
    if (result.success) onChunk?.(result.text);
    return result;
  }
  const key = settings?.apiKey || (provider === "gemini" ? process.env.GEMINI_API_KEY : "");
  if (!["lmstudio", "ollama"].includes(provider) && (!key || key === "not-needed")) {
    return fail(`API key for ${provider} is not configured.`);
  }
  const model = config.modelName || settings?.defaultModel;
  if (!model) return fail(`Model for ${provider} is not configured.`);
  try {
    if (provider === "gemini") {
      const ai = new GoogleGenAI({ apiKey: key!, ...(settings?.baseUrl ? { httpOptions: { baseUrl: settings.baseUrl } } : {}) });
      const request = { model, contents: content, config: {
        systemInstruction: version.systemInstruction || undefined,
        temperature: config.temperature, maxOutputTokens: config.maxOutputTokens, topP: config.topP,
      } };
      if (onChunk) {
        const stream = await ai.models.generateContentStream(request);
        let text = "";
        let tokensUsed: number | undefined;
        for await (const chunk of stream) {
          const part = chunk.text || "";
          text += part;
          if (chunk.usageMetadata?.totalTokenCount !== undefined) tokensUsed = chunk.usageMetadata.totalTokenCount;
          if (part) onChunk(part);
        }
        return { text, success: true, tokensUsed };
      }
      const result = await ai.models.generateContent(request);
      if (typeof result.text !== "string") return fail("Provider returned no text response.");
      return { text: result.text, success: true, tokensUsed: result.usageMetadata?.totalTokenCount, actualModel: result.modelVersion,
        truncated: result.candidates?.[0]?.finishReason === 'MAX_TOKENS' };
    }
    const defaults: Record<string, string> = {
      openai: "https://api.openai.com/v1", openrouter: "https://openrouter.ai/api/v1",
      lmstudio: "http://localhost:1234/v1", ollama: "http://localhost:11434/v1",
      anthropic: "https://api.anthropic.com/v1",
    };
    if (![...Object.keys(defaults), "custom"].includes(provider)) return fail("Unsupported provider.");
    const baseUrl = settings?.baseUrl || defaults[provider];
    if (!baseUrl) return fail(`Base URL for ${provider} is not configured.`);
    const anthropic = provider === "anthropic";
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (anthropic) {
      headers["x-api-key"] = key!;
      headers["anthropic-version"] = "2023-06-01";
    } else if (key && key !== "not-needed") headers.Authorization = `Bearer ${key}`;
    const messages = [
      ...(!anthropic && version.systemInstruction ? [{ role: "system", content: version.systemInstruction }] : []),
      { role: "user", content },
    ];
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/${anthropic ? "messages" : "chat/completions"}`, {
      method: "POST", headers, signal: AbortSignal.timeout(180000),
      // Current Anthropic models reject sampling parameters with HTTP 400; thinking also counts toward max_tokens.
      body: JSON.stringify({ model, messages,
        max_tokens: config.maxOutputTokens ?? (anthropic ? 16000 : undefined),
        ...(anthropic ? { system: version.systemInstruction || undefined }
          : { temperature: config.temperature, top_p: config.topP }),
      }),
    });
    if (!response.ok) return fail(`Provider ${provider} returned HTTP ${response.status}.`);
    const data: any = await response.json();
    if (anthropic && data.stop_reason === "refusal") return fail("Provider anthropic declined this request.");
    const text = anthropic ? data.content?.filter((part: any) => part.type === "text").map((part: any) => part.text).join("")
      : data.choices?.[0]?.message?.content;
    if (typeof text !== "string") return fail("Provider returned no text response.");
    const tokensUsed = anthropic && typeof data.usage?.input_tokens === "number" && typeof data.usage?.output_tokens === "number"
      ? data.usage.input_tokens + data.usage.output_tokens : data.usage?.total_tokens;
    // Providers without native streaming deliver one real, buffered chunk; no simulated typing.
    if (onChunk && text) onChunk(text);
    return { text, success: true, tokensUsed, actualModel: typeof data.model === 'string' ? data.model : undefined,
      truncated: anthropic ? data.stop_reason === "max_tokens" : data.choices?.[0]?.finish_reason === "length" };
  } catch {
    return fail(`Provider ${provider} request failed or timed out.`);
  }
}

export async function executeVersion(version: PromptVersion, variables: Record<string, string>, state?: AIIntegrationState,
  onChunk?: (text: string) => void) {
  const start = performance.now();
  const content = version.template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, name: string) =>
    variables[name.trim()] ?? `[Missing Variable: ${name.trim()}]`);
  let emitted = false;
  const emit = onChunk ? (text: string) => { emitted = true; onChunk(text); } : undefined;
  let result = await callProvider(version, content, state, emit);
  const config = version.modelConfig;
  // Never mix a partially streamed primary answer with a fallback answer.
  if (!result.success && !emitted && config.enableFallback && config.fallbackProvider) {
    const primaryError = result.error;
    result = await callProvider({ ...version, modelConfig: { ...config, provider: config.fallbackProvider,
      modelName: config.fallbackModelName || "" } }, content, state, emit);
    if (!result.success) result.error = `Primary: ${primaryError} Fallback: ${result.error}`;
  }
  return { ...result, latencyMs: Math.round(performance.now() - start) };
}
