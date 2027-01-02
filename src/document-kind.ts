import { detectPlatform } from './instruction-platforms';

/** ci: text for an app's instruction box. prompt: text sent as a message, of any length. agents: a rule file a coding tool reads from the project. */
export const KINDS = ['ci', 'prompt', 'agents'] as const;
export type DocumentKind = (typeof KINDS)[number];
export const isKind = (value: unknown): value is DocumentKind => KINDS.includes(value as DocumentKind);

/** {{name}} placeholders in order of first use. */
export const variables = (text: string) => [
  ...new Set([...text.matchAll(/\{\{\s*([^{}\r\n]+?)\s*\}\}/g)].map(m => m[1])),
];
/** Unfilled placeholders stay visible as written. */
export const fillVariables = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{\s*([^{}\r\n]+?)\s*\}\}/g, (whole, name: string) => values[name] || whole);

/** A guess from the path first, then the text. null when neither says anything; such a file is listed everywhere until the person sorts it. */
export function guessKind(relativePath: string, text = ''): DocumentKind | null {
  if (detectPlatform(relativePath)) return 'agents';
  const segments = relativePath.replace(/\\/g, '/').toLowerCase().split('/'),
    name = segments.at(-1)!.replace(/\.[^.]+$/, '');
  if (/^(readme|changelog|license|contributing)/.test(name)) return null;
  const word = (s: string, pattern: string) => new RegExp(`(^|[^a-z])(${pattern})([^a-z]|$)`).test(s);
  const ci = 'ci|instructions?|chatgpt|gemini|gem|claude|system prompt',
    prompt = '(mega|super)?prompts?';
  // The file's own name decides before the folders around it, and near folders before far ones.
  for (const part of [name, ...segments.slice(0, -1).reverse()]) {
    if (word(part, ci)) return 'ci';
    if (word(part, prompt)) return 'prompt';
  }
  return variables(text).length ? 'prompt' : null;
}
