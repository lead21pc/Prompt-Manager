import { AGENTS } from './agents';

/** A request a person can paste into code or a terminal to send a prompt the way this app sends one. It never holds a key. */
export type RequestApi = 'anthropic' | 'openai' | 'gemini';
export type RequestRole = 'system' | 'user';
export const REQUEST_APIS: { id: RequestApi; name: string }[] = [
  { id: 'anthropic', name: 'Anthropic Messages' },
  { id: 'openai', name: 'OpenAI Chat Completions' },
  { id: 'gemini', name: 'Gemini generateContent' },
];
/** Stands for the person's message when the text is the system prompt. */
export const USER_PLACEHOLDER = 'USER_MESSAGE';
const MODEL: Record<RequestApi, string> = {
  anthropic: AGENTS.find(a => a.api === 'anthropic')!.models[0].id,
  openai: AGENTS.find(a => a.api === 'openai')!.models[0].id,
  gemini: AGENTS.find(a => a.api === 'gemini')!.models[0].id,
};
const KEY: Record<RequestApi, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
};

export interface ApiRequest {
  url: string;
  /** Header name, value, and the environment variable whose value follows it. A key is only ever named, never written out. */
  headers: [name: string, value: string, env?: string][];
  body: unknown;
}
/** The same shapes the app's own calls use (backend/execution.ts), with the text as the system prompt or as the user message. */
export function apiRequest(api: RequestApi, role: RequestRole, text: string, model = MODEL[api]): ApiRequest {
  const user = role === 'user' ? text : USER_PLACEHOLDER,
    system = role === 'system' ? text : undefined,
    env = KEY[api];
  if (api === 'anthropic')
    return {
      url: 'https://api.anthropic.com/v1/messages',
      headers: [
        ['x-api-key', '', env],
        ['anthropic-version', '2023-06-01'],
      ],
      body: {
        model,
        max_tokens: 16000,
        ...(system ? { system } : {}),
        messages: [{ role: 'user', content: user }],
      },
    };
  if (api === 'openai')
    return {
      url: 'https://api.openai.com/v1/chat/completions',
      headers: [['Authorization', 'Bearer ', env]],
      body: {
        model,
        messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: user }],
      },
    };
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    headers: [['x-goog-api-key', '', env]],
    body: {
      ...(system ? { system_instruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: user }] }],
    },
  };
}
export const requestJson = (request: ApiRequest) => JSON.stringify(request.body, null, 2);
/** A PowerShell command for Windows. The body sits in a literal here-string, so nothing in the prompt is expanded, and goes
 * out as UTF-8 bytes, since Windows PowerShell 5.1 would otherwise send another encoding. */
export function requestPowerShell(request: ApiRequest) {
  const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
  const headers = request.headers
    .map(([name, value, env]) => `${quote(name)} = ${env ? `"${value}$env:${env}"` : quote(value)}`)
    .join('; ');
  return [
    "$body = @'",
    requestJson(request),
    "'@",
    `Invoke-RestMethod -Method Post -Uri ${quote(request.url)} -Headers @{ ${headers} } -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))`,
  ].join('\n');
}
