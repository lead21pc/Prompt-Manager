/** The three agents a person picks from. Each runs through a command-line tool the person is signed in to, or through an API key.
 * Models and reasoning levels as the providers list them on 2026-12-27; a person can type another model in Advanced mode. */
export type Family = 'claude' | 'chatgpt' | 'gemini';
export type Route = 'cli' | 'api';
export interface AgentModel {
  id: string;
  label: string;
  efforts: string[];
}
export interface Agent {
  family: Family;
  name: string;
  cli: string;
  api: string;
  models: AgentModel[];
}
export const AGENTS_CHECKED_AT = '2026-12-27';

const all = ['low', 'medium', 'high', 'xhigh', 'max'];
export const AGENTS: Agent[] = [
  {
    family: 'claude',
    name: 'Claude',
    cli: 'claude-cli',
    api: 'anthropic',
    models: [
      { id: 'claude-sonnet-5-6', label: 'Sonnet 5.6', efforts: all },
      { id: 'claude-opus-5-6', label: 'Opus 5.6', efforts: all },
      { id: 'claude-haiku-5-5', label: 'Haiku 5.5', efforts: all },
    ],
  },
  {
    family: 'chatgpt',
    name: 'ChatGPT',
    cli: 'codex-cli',
    api: 'openai',
    models: [
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', efforts: all },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna', efforts: ['none', ...all] },
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra', efforts: all },
    ],
  },
  // Antigravity names a model and its level in one slug, such as gemini-helium-low; it has no minimal level.
  {
    family: 'gemini',
    name: 'Gemini',
    cli: 'agy-cli',
    api: 'gemini',
    models: [
      { id: 'gemini-helium', label: 'Gemini Helium', efforts: ['minimal', 'low', 'medium', 'high', 'xhigh'] },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', efforts: ['low', 'medium', 'high'] },
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon', efforts: ['low', 'medium', 'high', 'xhigh'] },
    ],
  },
];
export const agent = (family: Family) => AGENTS.find(a => a.family === family)!;
export const familyOf = (provider: string) => AGENTS.find(a => a.cli === provider || a.api === provider)?.family;
export const routeOf = (provider: string): Route | undefined =>
  AGENTS.some(a => a.cli === provider) ? 'cli' : AGENTS.some(a => a.api === provider) ? 'api' : undefined;
/** Levels a model takes on a route, lowest first. Unknown models get the levels of the agent's first model. */
export function efforts(family: Family, route: Route, model: string) {
  const a = agent(family),
    levels = (a.models.find(m => m.id === model) || a.models[0]).efforts;
  return family === 'gemini' && route === 'cli' ? levels.filter(level => level !== 'minimal') : levels;
}
/** Whether the model is one listed above; Antigravity adds the level to the name, as in gemini-helium-low. */
export const knows = (family: Family, model: string) =>
  agent(family).models.some(m => m.id === model || model.startsWith(`${m.id}-`));
/** Simple mode answers at the lowest level: quick, and enough for the answers measured on the sample pairs.
 * A model the person typed gets no level, since an older or compatible model may refuse one. */
export const instant = (family: Family, route: Route, model: string) =>
  knows(family, model) ? efforts(family, route, model)[0] : undefined;

/** Input tokens a tool adds to every call on its own, measured on 2026-12-27 with its instructions kept out where it allows. */
export const OVERHEAD: Record<string, number> = { 'claude-cli': 200, 'codex-cli': 14500, 'agy-cli': 15400 };
/** A rough count: about four characters a token in English, fewer in Vietnamese and other scripts. Shown with ≈. */
export function estimateTokens(text: string) {
  let ascii = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) < 128) ascii++;
  return Math.ceil(ascii / 4 + (text.length - ascii) / 2);
}
