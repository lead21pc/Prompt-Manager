import { useMemo, useSyncExternalStore } from 'react';
import { translate } from './messages';
import type { Lang } from './messages';
import { KINDS } from './document-kind';
import type { DocumentKind } from './document-kind';
import { PLATFORMS, limitKey } from './instruction-platforms';
import type { OwnLimits } from './instruction-platforms';

export type { Lang };
export const TABS = ['home', 'edit', 'diff', 'audit', 'log', 'ver', 'lib', 'set'] as const;
/** plug: the tab of a plugin, named by the plugin setting. It is not in the side bar's fixed list. */
export type Tab = (typeof TABS)[number] | 'plug';
/** Home, Write and Settings always stay reachable; the rest can be hidden. */
export const HIDEABLE: readonly Tab[] = ['diff', 'audit', 'log', 'ver', 'lib'];
export const BRANDS = [
  { id: 'ink', name: ['Mực xanh', 'Ink blue'], main: '#1b34c9', mark: '#ffd43b' },
  { id: 'plum', name: ['Mận chín', 'Plum'], main: '#7a1f4f', mark: '#ffb8cc' },
  { id: 'moss', name: ['Rêu', 'Moss'], main: '#1f5a3c', mark: '#f3d34a' },
  { id: 'clay', name: ['Đất nung', 'Terracotta'], main: '#a13a1b', mark: '#ffd9a0' },
  { id: 'coal', name: ['Than', 'Charcoal'], main: '#26282f', mark: '#ffd43b' },
] as const;
export const DIFF_COLORS = [
  { name: ['Đỏ / xanh lá', 'Red / green'], del: '#e0322b', add: '#0f9d58' },
  { name: ['Cam / xanh dương', 'Orange / blue'], del: '#e06a00', add: '#1572d6' },
  { name: ['Hồng / xanh ngọc', 'Pink / teal'], del: '#d42a7d', add: '#0b9a9a' },
] as const;
export const SCALES = [0, 0.9, 1, 1.25, 1.5] as const; // 0: fit the window

export interface Settings {
  workbench: 'simple' | 'advanced';
  startupWorkbench: 'last' | 'simple' | 'advanced';
  simpleTab: Tab;
  advancedTab: Tab;
  simpleFiles: boolean;
  advancedFiles: boolean;
  lang: Lang;
  tab: Tab;
  area: DocumentKind;
  adv: boolean;
  files: boolean;
  theme: 'auto' | 'light' | 'dark';
  brand: string;
  del: string;
  add: string;
  strength: number;
  fontSize: number;
  scale: number;
  dense: boolean;
  hide: Tab[];
  /** Height of the picker above the comparison (0: follow the window), and platform limits the person corrected. */
  split: number;
  limits: OwnLimits;
  /** The plugin whose tab is open. */
  plugin: string;
}
export const DEFAULTS: Settings = {
  workbench: 'simple',
  startupWorkbench: 'last',
  simpleTab: 'home',
  advancedTab: 'home',
  simpleFiles: true,
  advancedFiles: true,
  lang: 'vi',
  tab: 'home',
  area: 'ci',
  adv: false,
  files: true,
  theme: 'auto',
  brand: 'ink',
  del: '#e0322b',
  add: '#0f9d58',
  strength: 26,
  fontSize: 16,
  scale: 0,
  dense: false,
  hide: [],
  split: 0,
  limits: {},
  plugin: '',
};
/** Where you are and how you read stay put when the look is reset. */
const LOOK = ['theme', 'brand', 'del', 'add', 'strength', 'fontSize', 'scale', 'dense', 'hide', 'split'] as const;
const KEY = 'pm-settings';

const between = (min: number, max: number) => (v: unknown) => typeof v === 'number' && v >= min && v <= max;
const oneOf = (values: readonly unknown[]) => (v: unknown) => values.includes(v);
const flag = oneOf([true, false]),
  color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const LIMIT_KEYS = PLATFORMS.flatMap(p => p.limits.map(l => limitKey(p, l)));
export const isLimit = (v: unknown): v is number => Number.isInteger(v) && between(1, 10_000_000)(v);
const valid: Record<keyof Settings, (v: unknown) => boolean> = {
  workbench: oneOf(['simple', 'advanced']),
  startupWorkbench: oneOf(['last', 'simple', 'advanced']),
  simpleTab: oneOf([...TABS, 'plug']),
  advancedTab: oneOf([...TABS, 'plug']),
  simpleFiles: flag,
  advancedFiles: flag,
  lang: oneOf(['vi', 'en']),
  tab: oneOf([...TABS, 'plug']),
  area: oneOf(KINDS),
  adv: flag,
  files: flag,
  theme: oneOf(['auto', 'light', 'dark']),
  brand: oneOf(BRANDS.map(b => b.id)),
  del: color,
  add: color,
  strength: between(8, 40),
  fontSize: between(14, 21),
  scale: oneOf(SCALES),
  dense: flag,
  hide: v => Array.isArray(v) && v.every(t => HIDEABLE.includes(t)),
  split: v => v === 0 || between(150, 4000)(v),
  limits: v =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.entries(v).every(([key, max]) => LIMIT_KEYS.includes(key) && isLimit(max)),
  plugin: v => typeof v === 'string' && v.length <= 40,
};
/** Keeps every usable value and falls back per field, so one damaged value never resets the rest. */
export function readSettings(raw: string | null): Settings {
  let saved: any;
  try {
    saved = JSON.parse(raw || '');
  } catch {
    /* First run or damaged storage. */
  }
  const result = { ...DEFAULTS } as any;
  // A first run shows the details: the people this app is for want the model, effort and revision controls at once.
  if (!raw) result.adv = true;
  if (saved && typeof saved === 'object')
    for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) if (valid[key](saved[key])) result[key] = saved[key];
  if (result.hide.includes(result.tab)) result.tab = 'edit';
  // Existing canvas profiles predate the workbench choice. Keep their current tool and file drawer.
  if (saved && !valid.workbench(saved.workbench) && valid.tab(saved.tab)) result.workbench = 'advanced';
  const tabKey = result.workbench === 'simple' ? 'simpleTab' : 'advancedTab',
    filesKey = result.workbench === 'simple' ? 'simpleFiles' : 'advancedFiles';
  if (!saved || !valid[tabKey](saved[tabKey])) result[tabKey] = result.tab;
  if (!saved || !valid[filesKey](saved[filesKey])) result[filesKey] = result.files;
  for (const key of ['simpleTab', 'advancedTab']) if (result.hide.includes(result[key])) result[key] = 'edit';
  result.tab = result[tabKey];
  result.files = result[filesKey];
  return result;
}
export const fitScale = (width: number, height: number) =>
  Math.round(Math.min(2.4, Math.max(1, Math.min(width / 1700, height / 900))) * 20) / 20;

function stored() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
let current = typeof window === 'undefined' ? DEFAULTS : readSettings(stored());
let initialWorkbenchPending = false;
if (typeof window !== 'undefined') {
  let saved: any;
  try {
    saved = JSON.parse(stored() || '');
  } catch {
    /* New or damaged settings. */
  }
  initialWorkbenchPending =
    !valid.workbench(saved?.workbench) && !valid.tab(saved?.tab) && current.startupWorkbench === 'last';
  if (current.startupWorkbench !== 'last')
    current = {
      ...current,
      workbench: current.startupWorkbench,
      tab: current[`${current.startupWorkbench}Tab`],
      files: current[`${current.startupWorkbench}Files`],
    };
}
const listeners = new Set<() => void>();
export function setSettings(patch: Partial<Settings>) {
  const workbench = patch.workbench || current.workbench;
  if (patch.workbench) initialWorkbenchPending = false;
  const tab = patch.tab ?? patch[`${workbench}Tab`] ?? current[`${workbench}Tab`],
    files = patch.files ?? patch[`${workbench}Files`] ?? current[`${workbench}Files`];
  current = { ...current, ...patch, workbench, tab, files, [`${workbench}Tab`]: tab, [`${workbench}Files`]: files };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* The choice still applies until the window closes. */
  }
  apply();
  listeners.forEach(notify => notify());
}
/** A saved board selects Advanced only for a profile that has never chosen a workbench. */
export function resolveInitialWorkbench(savedBoard: boolean) {
  if (!initialWorkbenchPending) return;
  setSettings({ workbench: savedBoard ? 'advanced' : 'simple' });
}
export const resetLook = () => setSettings(Object.fromEntries(LOOK.map(key => [key, DEFAULTS[key]])));

function apply() {
  const root = document.documentElement,
    s = current,
    brand = BRANDS.find(b => b.id === s.brand)!;
  root.lang = s.lang;
  root.style.colorScheme = s.theme === 'auto' ? '' : s.theme;
  const vars = {
    brand: brand.main,
    mark: brand.mark,
    add: s.add,
    del: s.del,
    k1: `${s.strength}%`,
    k2: `${Math.min(s.strength * 2.4, 80)}%`,
    fs: `${s.fontSize}px`,
    gap: s.dense ? '14px' : '30px',
    pad: s.dense ? '15px' : '26px',
    row: s.dense ? '2px' : '7px',
    zoom: String(s.scale || fitScale(window.innerWidth, window.innerHeight)),
  };
  for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value);
  void window.promptManagerDesktop?.setLanguage?.(s.lang);
}
export function startSettings() {
  apply();
  window.addEventListener('resize', apply);
}

export type Pair = readonly [vi: string, en: string];
/** Text shown to people: a pair written here, or a raw message from the server that is translated when shown. */
export type Message = string | Pair;
/** What each area is called, and what belongs in it. */
export const AREAS: Record<DocumentKind, { name: Pair; caption: Pair }> = {
  ci: {
    name: ['Custom Instruction', 'Custom Instruction'],
    caption: [
      'Luật chung bạn dán vào ChatGPT, Claude, Gemini hoặc một Project',
      'Standing rules you paste into ChatGPT, Claude, Gemini or a Project',
    ],
  },
  prompt: {
    name: ['Prompt / Megaprompt', 'Prompt / Megaprompt'],
    caption: [
      'Lời nhờ gửi thẳng cho model, từ một câu có biến tới bản dài nhiều phần',
      'Requests you send to a model, from one line with blanks to a long text in parts',
    ],
  },
  agents: {
    name: ['AGENTS.md', 'AGENTS.md'],
    caption: [
      'File luật trong dự án cho công cụ viết code, gồm cả CLAUDE.md và SKILL.md',
      'Rule files in a project for coding tools, including CLAUDE.md and SKILL.md',
    ],
  },
};
export class UiError extends Error {
  constructor(readonly pair: Pair) {
    super(pair[0]);
  }
}
export const toMessage = (e: unknown): Message =>
  e instanceof UiError ? e.pair : e instanceof Error ? e.message : String(e);

export function useUi() {
  const settings = useSyncExternalStore(
    notify => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => current,
  );
  return useMemo(() => {
    const { lang } = settings,
      locale = lang === 'en' ? 'en-US' : 'vi-VN';
    return {
      ...settings,
      L: (vi: string, en: string) => (lang === 'en' ? en : vi),
      say: (m: Message) => (typeof m === 'string' ? translate(m, lang) : m[lang === 'en' ? 1 : 0]),
      n: (value: number) => value.toLocaleString(locale),
      when: (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'medium' }),
    };
  }, [settings]);
}
