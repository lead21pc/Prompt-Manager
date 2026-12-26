import { isMap, parseDocument } from 'yaml';

/** id names a plan in stored version records; keep it stable when the label changes. */
export type PlatformLimit = { id?: string; label: string; max: number; unit: 'chars' | 'lines'; kind: 'hard' | 'advice'; official: boolean };
export type InstructionPlatform = {
  id: string; name: string;
  /** field: text pasted into an app's box. file: a file the tool reads from disk. */
  surface: 'field' | 'file';
  target: string; limits: PlatformLimit[]; source?: string; note?: string;
};
export type InstructionCheck = { level: 'ok' | 'info' | 'warn' | 'error'; text: string };

/** Vendors change these numbers. Update the data and this date together; mark figures without a vendor page as unofficial. */
export const PLATFORMS_CHECKED_AT = '2026-12-26';
export const PLATFORMS: InstructionPlatform[] = [
  { id: 'chatgpt', name: 'ChatGPT · Custom instructions', surface: 'field', target: 'Settings › Personalization › ChatGPT instructions',
    limits: [{ id: 'free', label: 'Free / Go', max: 1500, unit: 'chars', kind: 'hard', official: true },
      { id: 'paid', label: 'Plus / Pro / Business / Enterprise / Edu', max: 5000, unit: 'chars', kind: 'hard', official: true }],
    source: 'https://help.openai.com/en/articles/8096356-custom-instructions-in-chatgpt' },
  { id: 'chatgpt-project', name: 'ChatGPT · Project instructions', surface: 'field', target: 'Project › Project instructions',
    limits: [{ label: 'Project', max: 8000, unit: 'chars', kind: 'advice', official: false }] },
  { id: 'claude-project', name: 'Claude · Project instructions', surface: 'field', target: 'Project › Set project instructions', limits: [],
    source: 'https://support.claude.com/en/articles/9519177-how-can-i-create-and-manage-projects' },
  { id: 'gemini-gem', name: 'Gemini · Gem', surface: 'field', target: 'Gem editor › Instructions',
    limits: [{ label: 'Gem', max: 4000, unit: 'chars', kind: 'advice', official: false }],
    source: 'https://support.google.com/gemini/answer/15235603' },
  { id: 'claude-code', name: 'Claude Code · CLAUDE.md', surface: 'file', target: 'CLAUDE.md',
    limits: [{ label: 'CLAUDE.md', max: 200, unit: 'lines', kind: 'advice', official: true }], source: 'https://code.claude.com/docs/en/memory' },
  { id: 'agent-skill', name: 'Agent Skill · SKILL.md', surface: 'file', target: '<tên-skill>/SKILL.md',
    limits: [{ label: 'Phần thân', max: 500, unit: 'lines', kind: 'advice', official: true }],
    source: 'https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices' },
  { id: 'copilot', name: 'GitHub Copilot · instructions', surface: 'file', target: '.github/copilot-instructions.md hoặc .github/instructions/*.instructions.md', limits: [],
    source: 'https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions' },
  { id: 'cursor', name: 'Cursor · rule', surface: 'file', target: '.cursor/rules/*.mdc',
    limits: [{ label: 'Rule', max: 500, unit: 'lines', kind: 'advice', official: false }] },
  { id: 'agents-md', name: 'AGENTS.md', surface: 'file', target: 'AGENTS.md', limits: [] },
];

export type DeploymentTarget = { id: string; name: string; limit?: PlatformLimit };
/** One target per budget: plans with their own hard limit need their own text. */
export const deploymentTargets: DeploymentTarget[] = PLATFORMS.flatMap((p): DeploymentTarget[] => {
  const plans = p.limits.filter(l => l.id);
  return plans.length ? plans.map(limit => ({ id: `${p.id}:${limit.id}`, name: `${p.name} · ${limit.label}`, limit })) : [{ id: p.id, name: p.name, limit: p.limits[0] }];
});

export function detectPlatform(relativePath: string): string | undefined {
  const file = relativePath.replace(/\\/g, '/').toLowerCase(), name = file.split('/').at(-1)!;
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
  const raw = match[0], body = text.slice(raw.length), parsed = parseDocument(match[1], { uniqueKeys: true });
  if (parsed.errors.length) return /^[\w-]+[ \t]*:/m.test(match[1]) ? { raw, body, error: parsed.errors[0].message } : { raw: '', body: text };
  if (parsed.contents === null) return { raw, body, fields: {} };
  if (!isMap(parsed.contents)) return { raw: '', body: text };
  return { raw, body, fields: parsed.toJS() };
}

/** UTF-16 units with LF line breaks, as a browser text box holds the text: a CRLF file is shorter once pasted. */
export const countChars = (text: string) => text.replace(/\r\n/g, '\n').length;
export const countLines = (text: string) => text === '' ? 0 : text.replace(/\r?\n$/, '').split(/\r?\n/).length;
export const measure = (text: string, unit: PlatformLimit['unit']) => unit === 'chars' ? countChars(text) : countLines(text);
const number = (value: number) => value.toLocaleString('vi-VN');
const unitName = { chars: 'ký tự', lines: 'dòng' };

export function inspectInstruction(platform: InstructionPlatform, text: string, relativePath = ''): InstructionCheck[] {
  const checks: InstructionCheck[] = [], front = splitFrontmatter(text);
  if (!text.trim()) checks.push({ level: 'warn', text: 'Nội dung đang trống.' });
  for (const limit of platform.limits) {
    const used = measure(platform.id === 'agent-skill' ? front.body : text, limit.unit), over = used - limit.max, unit = unitName[limit.unit];
    const suffix = limit.official ? '' : ' (số chưa có nguồn chính thức)';
    checks.push(over > 0
      ? { level: limit.kind === 'hard' ? 'error' : 'warn', text: `${limit.label}: ${number(used)}/${number(limit.max)} ${unit}, ${limit.kind === 'hard' ? 'vượt giới hạn' : 'dài hơn mức khuyến nghị'} ${number(over)}${suffix}.` }
      : { level: 'ok', text: `${limit.label}: ${number(used)}/${number(limit.max)} ${unit}, còn ${number(-over)}${suffix}.` });
  }
  if (!platform.limits.length) checks.push({ level: 'info', text: 'Không tìm thấy giới hạn độ dài do nền tảng công bố.' });
  if (text !== text.normalize('NFC')) checks.push({ level: 'warn', text: 'Có chữ dùng dấu tổ hợp rời (NFD); số ký tự bị đếm dài hơn chữ nhìn thấy.' });
  if (platform.surface === 'field') {
    if (front.raw) checks.push({ level: 'warn', text: 'Có frontmatter YAML; ô dán sẽ nhận nó như văn bản thường.' });
    return checks;
  }
  if (front.error) checks.push({ level: 'error', text: `Frontmatter YAML lỗi: ${front.error.split('\n')[0]}` });
  else if (platform.id === 'agent-skill') {
    const { name, description } = front.fields || {};
    if (typeof name !== 'string' || !name) checks.push({ level: 'error', text: 'Thiếu trường name trong frontmatter.' });
    else {
      if (name.length > 64) checks.push({ level: 'error', text: `name dài ${name.length}/64 ký tự.` });
      if (!/^[a-z0-9-]+$/.test(name)) checks.push({ level: 'error', text: 'name chỉ được dùng chữ thường không dấu, số và dấu gạch ngang.' });
      if (/anthropic|claude/.test(name)) checks.push({ level: 'error', text: 'name không được chứa "anthropic" hoặc "claude".' });
    }
    if (typeof description !== 'string' || !description.trim()) checks.push({ level: 'error', text: 'Thiếu trường description trong frontmatter.' });
    else {
      if (description.length > 1024) checks.push({ level: 'error', text: `description dài ${number(description.length)}/1.024 ký tự.` });
      if (/<[^>]+>/.test(description)) checks.push({ level: 'error', text: 'description không được chứa thẻ XML.' });
    }
  } else if (platform.id === 'copilot' && /\.instructions\.md$/i.test(relativePath) && !front.fields?.applyTo)
    checks.push({ level: 'error', text: 'File theo đường dẫn cần trường applyTo trong frontmatter.' });
  return checks;
}
