import { isMap, parseDocument } from 'yaml';
import { translate } from './messages';
import type { Lang } from './messages';

/** id names a plan in stored version records; keep it stable when the label changes. */
export type PlatformLimit = {
  id?: string;
  label: string;
  max: number;
  unit: 'chars' | 'lines';
  kind: 'hard' | 'advice';
  official: boolean;
  /** app: read inside the product itself, which the vendor's pages do not mention. own: typed by the person in Settings. */
  from?: 'app' | 'own';
};
export type InstructionPlatform = {
  id: string;
  name: string;
  /** field: text pasted into an app's box. file: a file the tool reads from disk. */
  surface: 'field' | 'file';
  target: string;
  limits: PlatformLimit[];
  source?: string;
  note?: string;
};
export type InstructionCheck = { level: 'ok' | 'info' | 'warn' | 'error'; text: string };

/** Vendors change these numbers. Update the data and this date together; mark figures without a vendor page as unofficial. */
export const PLATFORMS_CHECKED_AT = '2026-12-27';
export const PLATFORMS: InstructionPlatform[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT · Custom instructions',
    surface: 'field',
    target: 'Settings › Personalization › ChatGPT instructions',
    limits: [
      { id: 'free', label: 'Free / Go', max: 1500, unit: 'chars', kind: 'hard', official: true },
      {
        id: 'paid',
        label: 'Plus / Pro / Business / Enterprise / Edu',
        max: 5000,
        unit: 'chars',
        kind: 'hard',
        official: true,
      },
    ],
    source: 'https://help.openai.com/en/articles/8096356-custom-instructions-in-chatgpt',
  },
  {
    id: 'chatgpt-project',
    name: 'ChatGPT · Project instructions',
    surface: 'field',
    target: 'Project › Project instructions',
    limits: [{ label: 'Project', max: 8000, unit: 'chars', kind: 'hard', official: false, from: 'app' }],
  },
  {
    id: 'claude-project',
    name: 'Claude · Project instructions',
    surface: 'field',
    target: 'Project › Set project instructions',
    limits: [{ label: 'Project', max: 32768, unit: 'chars', kind: 'hard', official: false, from: 'app' }],
    source: 'https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects',
  },
  // Gems left personal Google accounts on 2026-12-17. A Gemini Skill is a SKILL.md, written in the app or imported, with no stated limit.
  { id: 'gemini-skill', name: 'Gemini · Skill', surface: 'field', target: 'Gemini › Skills › SKILL.md', limits: [] },
  {
    id: 'claude-code',
    name: 'Claude Code · CLAUDE.md',
    surface: 'file',
    target: 'CLAUDE.md',
    limits: [{ label: 'CLAUDE.md', max: 200, unit: 'lines', kind: 'advice', official: true }],
    source: 'https://code.claude.com/docs/en/memory',
  },
  {
    id: 'agent-skill',
    name: 'Agent Skill · SKILL.md',
    surface: 'file',
    target: '<tên-skill>/SKILL.md',
    limits: [{ label: 'Phần thân', max: 500, unit: 'lines', kind: 'advice', official: true }],
    source: 'https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices',
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot · instructions',
    surface: 'file',
    target: '.github/copilot-instructions.md hoặc .github/instructions/*.instructions.md',
    limits: [],
    source: 'https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions',
  },
  {
    id: 'cursor',
    name: 'Cursor · rule',
    surface: 'file',
    target: '.cursor/rules/*.mdc',
    limits: [{ label: 'Rule', max: 500, unit: 'lines', kind: 'advice', official: false }],
  },
  { id: 'agents-md', name: 'AGENTS.md', surface: 'file', target: 'AGENTS.md', limits: [] },
];

/** People see a new limit before anyone can update this file, so Settings may replace a figure. The key matches the deployment target. */
export type OwnLimits = Record<string, number>;
export const limitKey = (platform: InstructionPlatform, limit: PlatformLimit) =>
  limit.id ? `${platform.id}:${limit.id}` : platform.id;
const own = (limit: PlatformLimit, max?: number): PlatformLimit =>
  max && max !== limit.max ? { ...limit, max, official: false, from: 'own' } : limit;
export const withLimits = (platform: InstructionPlatform, limits: OwnLimits): InstructionPlatform => ({
  ...platform,
  limits: platform.limits.map(l => own(l, limits[limitKey(platform, l)])),
});
export type DeploymentTarget = { id: string; name: string; limit?: PlatformLimit };
/** One target per budget: plans with their own hard limit need their own text. */
export const deploymentTargets: DeploymentTarget[] = PLATFORMS.flatMap((p): DeploymentTarget[] => {
  const plans = p.limits.filter(l => l.id);
  return plans.length
    ? plans.map(limit => ({ id: `${p.id}:${limit.id}`, name: `${p.name} · ${limit.label}`, limit }))
    : [{ id: p.id, name: p.name, limit: p.limits[0] }];
});

export const targetLimit = (id: string, limits: OwnLimits) => {
  const limit = deploymentTargets.find(t => t.id === id)?.limit;
  return limit && own(limit, limits[id]);
};

/** Prompts are sent as messages, so they have no platform box or limit. */
export const PROMPT_TARGET = 'prompt';
/** One target can carry several independent lines, such as three projects on the same platform: "chatgpt-project#FTH". */
export const joinTarget = (id: string, line: string) => (line.trim() ? `${id}#${line.trim()}` : id);
export function splitTarget(target: string): { id: string; line: string; name?: string } {
  const at = target.indexOf('#'),
    id = at < 0 ? target : target.slice(0, at);
  return {
    id,
    line: at < 0 ? '' : target.slice(at + 1),
    name: id === PROMPT_TARGET ? 'Prompt' : deploymentTargets.find(t => t.id === id)?.name,
  };
}

export function detectPlatform(relativePath: string): string | undefined {
  const file = relativePath.replace(/\\/g, '/').toLowerCase(),
    name = file.split('/').at(-1)!;
  if (name === 'skill.md') return 'agent-skill';
  if (name === 'claude.md' || name === 'claude.local.md') return 'claude-code';
  if (name === 'agents.md') return 'agents-md';
  if (name === 'copilot-instructions.md' || name.endsWith('.instructions.md')) return 'copilot';
  if (name.endsWith('.mdc')) return 'cursor';
  return undefined;
}

export type Frontmatter = { raw: string; body: string; fields?: Record<string, unknown>; error?: string };
/** A leading --- block counts as frontmatter only when it is a YAML mapping, is empty, or is broken YAML; prose between two rules is body. */
export function splitFrontmatter(text: string): Frontmatter {
  const match = /^---[ \t]*\r?\n((?:[\s\S]*?\r?\n)?)---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!match) return { raw: '', body: text };
  const raw = match[0],
    body = text.slice(raw.length),
    parsed = parseDocument(match[1], { uniqueKeys: true });
  if (parsed.errors.length)
    return /^[\w-]+[ \t]*:/m.test(match[1]) ? { raw, body, error: parsed.errors[0].message } : { raw: '', body: text };
  if (parsed.contents === null) return { raw, body, fields: {} };
  if (!isMap(parsed.contents)) return { raw: '', body: text };
  return { raw, body, fields: parsed.toJS() };
}

/** UTF-16 units with LF line breaks, as a browser text box holds the text: a CRLF file is shorter once pasted. */
export const countChars = (text: string) => text.replace(/\r\n/g, '\n').length;
export const countLines = (text: string) => (text === '' ? 0 : text.replace(/\r?\n$/, '').split(/\r?\n/).length);
export const measure = (text: string, unit: PlatformLimit['unit']) =>
  unit === 'chars' ? countChars(text) : countLines(text);

export function inspectInstruction(
  platform: InstructionPlatform,
  text: string,
  relativePath = '',
  lang: Lang = 'vi',
): InstructionCheck[] {
  const L = (vi: string, en: string) => (lang === 'en' ? en : vi),
    number = (value: number) => value.toLocaleString(L('vi-VN', 'en-US'));
  const checks: InstructionCheck[] = [],
    front = splitFrontmatter(text);
  const add = (level: InstructionCheck['level'], vi: string, en: string) => checks.push({ level, text: L(vi, en) });
  if (!text.trim()) add('warn', 'Nội dung đang trống.', 'There is no text yet.');
  for (const limit of platform.limits) {
    const used = measure(platform.id === 'agent-skill' ? front.body : text, limit.unit),
      over = used - limit.max,
      hard = limit.kind === 'hard';
    const amount = `${translate(limit.label, lang)}: ${number(used)}/${number(limit.max)} ${limit.unit === 'chars' ? L('ký tự', 'characters') : L('dòng', 'lines')}`;
    const suffix = limit.official
      ? ''
      : limit.from === 'own'
        ? L(' (số của bạn)', ' (your figure)')
        : limit.from === 'app'
          ? L(' (thấy trong app, hãng không công bố)', ' (seen in the app, not published)')
          : L(' (số chưa có nguồn chính thức)', ' (no official source for this figure)');
    if (over > 0)
      add(
        hard ? 'error' : 'warn',
        `${amount}, ${hard ? 'vượt giới hạn' : 'dài hơn mức khuyến nghị'} ${number(over)}${suffix}.`,
        `${amount}, ${number(over)} over the ${hard ? 'limit' : 'recommended length'}${suffix}.`,
      );
    else add('ok', `${amount}, còn ${number(-over)}${suffix}.`, `${amount}, ${number(-over)} left${suffix}.`);
  }
  if (!platform.limits.length)
    add(
      'info',
      'Không tìm thấy giới hạn độ dài do nền tảng công bố.',
      'No length limit published by the platform was found.',
    );
  if (text !== text.normalize('NFC'))
    add(
      'warn',
      'Có chữ dùng dấu tổ hợp rời (NFD); số ký tự bị đếm dài hơn chữ nhìn thấy.',
      'Some letters use separate combining marks (NFD), so the count is longer than the text you see.',
    );
  if (platform.surface === 'field') {
    if (front.raw)
      add(
        'warn',
        'Có frontmatter YAML; ô dán sẽ nhận nó như văn bản thường.',
        'There is YAML frontmatter; the text box will take it as ordinary text.',
      );
    return checks;
  }
  const missing = (field: string) =>
    add('error', `Thiếu trường ${field} trong frontmatter.`, `The ${field} field is missing from the frontmatter.`);
  if (front.error)
    add(
      'error',
      `Frontmatter YAML lỗi: ${front.error.split('\n')[0]}`,
      `YAML frontmatter error: ${front.error.split('\n')[0]}`,
    );
  else if (platform.id === 'agent-skill') {
    const { name, description } = front.fields || {};
    if (typeof name !== 'string' || !name) missing('name');
    else {
      if (name.length > 64) add('error', `name dài ${name.length}/64 ký tự.`, `name has ${name.length}/64 characters.`);
      if (!/^[a-z0-9-]+$/.test(name))
        add(
          'error',
          'name chỉ được dùng chữ thường không dấu, số và dấu gạch ngang.',
          'name may only use lowercase letters without accents, digits and hyphens.',
        );
      if (/anthropic|claude/.test(name))
        add(
          'error',
          'name không được chứa "anthropic" hoặc "claude".',
          'name must not contain "anthropic" or "claude".',
        );
    }
    if (typeof description !== 'string' || !description.trim()) missing('description');
    else {
      if (description.length > 1024)
        add(
          'error',
          `description dài ${number(description.length)}/${number(1024)} ký tự.`,
          `description has ${number(description.length)}/${number(1024)} characters.`,
        );
      if (/<[^>]+>/.test(description))
        add('error', 'description không được chứa thẻ XML.', 'description must not contain XML tags.');
    }
  } else if (platform.id === 'copilot' && /\.instructions\.md$/i.test(relativePath) && !front.fields?.applyTo)
    add(
      'error',
      'File theo đường dẫn cần trường applyTo trong frontmatter.',
      'A path-specific file needs an applyTo field in its frontmatter.',
    );
  return checks;
}
