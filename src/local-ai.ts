import type { Pair } from './settings';

/** A model a local server offers. size in bytes; context in tokens, when the server says. */
export interface LocalModel {
  id: string;
  size?: number;
  parameters?: string;
  quantization?: string;
  context?: number;
  loaded?: boolean;
}
export type LocalServers = Record<'ollama' | 'lmstudio', { running: boolean; models: LocalModel[] }>;
export const LOCAL_NAMES: Record<keyof LocalServers, string> = { ollama: 'Ollama', lmstudio: 'LM Studio' };
/** Local models are slower and hold less: fewer differences go into each call by default. */
export const LOCAL_PER_CALL = 8;
/** Room kept for the answer when checking that a request fits. */
export const ANSWER_ROOM = 4096;

/** "4.7 GB · 8B · Q4_K_M", from what the server told. */
export function modelDetails(m: LocalModel, n: (v: number) => string): string {
  return [
    m.size ? `${n(Math.round(m.size / 1e8) / 10)} GB` : '',
    m.parameters || '',
    m.quantization || '',
    m.context ? contextLabel(m.context, n) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** Contexts are powers of two: 32768 tokens read as 32k, as the servers name them. */
export const contextLabel = (tokens: number, n: (v: number) => string) => `${n(Math.round(tokens / 1024))}k`;
/** Whether one call, about input tokens, fits the model's context with room for the answer. Unknown context: assume it fits. */
export function fits(input: number, context?: number) {
  return !context || input + ANSWER_ROOM <= context;
}
export const NOT_RUNNING: Pair = ['chưa chạy', 'not running'];
