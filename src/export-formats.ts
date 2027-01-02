import { stringify } from 'yaml';
import { detectPlatform, splitFrontmatter } from './instruction-platforms';
import type { Pair } from './settings';

/** Where each tool reads its rules in a project. Checked against the vendors' pages on the date below; update both together. */
export const EXPORTS_CHECKED_AT = '2026-12-27';
export type ExportFormat = 'agents-md' | 'claude-md' | 'claude-skill' | 'agy-skill' | 'cursor' | 'copilot';
export type ExportInfo = {
  id: ExportFormat;
  name: string;
  path: (name: string) => string;
  reads: Pair;
  skill?: boolean;
  source: string;
};
export const EXPORTS: ExportInfo[] = [
  {
    id: 'agents-md',
    name: 'AGENTS.md',
    path: () => 'AGENTS.md',
    reads: [
      'Codex, Cursor, Copilot, Antigravity và nhiều agent khác đọc ở gốc dự án.',
      'Read at the project root by Codex, Cursor, Copilot, Antigravity and many other agents.',
    ],
    source: 'https://agents.md',
  },
  {
    id: 'claude-md',
    name: 'Claude Code · CLAUDE.md',
    path: () => 'CLAUDE.md',
    reads: ['Claude Code nạp ở mỗi phiên trong dự án.', 'Claude Code loads it in every session in the project.'],
    source: 'https://code.claude.com/docs/en/memory',
  },
  {
    id: 'claude-skill',
    name: 'Claude Code · Skill',
    path: name => `.claude/skills/${name}/SKILL.md`,
    skill: true,
    reads: [
      'Claude Code dùng khi mô tả khớp việc đang làm, hoặc khi gõ /tên.',
      'Claude Code uses it when the description fits the task, or on /name.',
    ],
    source: 'https://code.claude.com/docs/en/skills',
  },
  {
    id: 'agy-skill',
    name: 'Antigravity · Skill',
    path: name => `.agents/skills/${name}/SKILL.md`,
    skill: true,
    reads: [
      'Antigravity đọc skill của workspace ở đây; Gemini app nhập được cùng file SKILL.md này.',
      'Antigravity reads workspace skills here; the Gemini app can import the same SKILL.md.',
    ],
    source: 'https://antigravity.google/docs/skills',
  },
  {
    id: 'cursor',
    name: 'Cursor · rule',
    path: name => `.cursor/rules/${name}.mdc`,
    reads: [
      'Cursor áp dụng trong mọi cuộc hội thoại (alwaysApply).',
      'Cursor applies it in every conversation (alwaysApply).',
    ],
    source: 'https://cursor.com/docs/rules',
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    path: () => '.github/copilot-instructions.md',
    reads: ['Copilot dùng cho mọi yêu cầu trong repository.', 'Copilot uses it for every request in the repository.'],
    source: 'https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions',
  },
];
export type ExportRequest = { formats: ExportFormat[]; name: string; description: string };
export type ExportFile = { format: ExportFormat; path: string; content: string };
export const EXPORT_LIMITS = { name: 64, description: 1024 };
/** Names Windows keeps for devices, with or without an extension: a file called con.mdc is written to the console, not to the disk. */
export const reservedName = (part: string) => /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i.test(part);

/** "Quy tắc lõi v2.md" becomes "quy-tac-loi-v2", the shape skill names take. */
export function slug(file: string) {
  const base = file
    .replace(/\\/g, '/')
    .split('/')
    .at(-1)!
    .replace(/\.[^.]+$/, '');
  const name = base === 'SKILL' ? file.replace(/\\/g, '/').split('/').at(-2) || base : base;
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, EXPORT_LIMITS.name)
    .replace(/-+$/, '');
}

/** What the source file already says about itself: a skill's name and description, a Cursor rule's description. */
export function sourceFields(text: string, relativePath: string) {
  const front = splitFrontmatter(text),
    fields = front.fields || {};
  const named = typeof fields.name === 'string' ? slug(fields.name) : '';
  return {
    name: named || slug(relativePath),
    description: typeof fields.description === 'string' ? fields.description.trim() : '',
  };
}

/** Problems that stop the export, as message pairs. Empty when it can go. */
export function exportProblems(request: ExportRequest): Pair[] {
  const problems: Pair[] = [],
    wanted = new Set(request.formats);
  if (!request.formats.length)
    problems.push(['Chọn ít nhất một chỗ để xuất.', 'Choose at least one place to export to.']);
  if ([...wanted].some(f => !EXPORTS.some(e => e.id === f)))
    problems.push(['Có định dạng xuất không hợp lệ.', 'An export format is not valid.']);
  const named = EXPORTS.some(e => wanted.has(e.id) && e.path('x') !== e.path('y')),
    skill = EXPORTS.some(e => wanted.has(e.id) && e.skill);
  if (named) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(request.name) || request.name.length > EXPORT_LIMITS.name)
      problems.push([
        'Tên chỉ dùng chữ thường không dấu, số và dấu gạch ngang, tối đa 64 ký tự.',
        'The name may use lowercase letters without accents, digits and hyphens, up to 64 characters.',
      ]);
    if (reservedName(request.name))
      problems.push([
        'Windows dành tên này cho thiết bị; hãy chọn tên khác.',
        'Windows keeps this name for a device; choose another name.',
      ]);
    if (wanted.has('claude-skill') && /anthropic|claude/.test(request.name))
      problems.push([
        'Tên skill của Claude không được chứa "anthropic" hoặc "claude".',
        'A Claude skill name must not contain "anthropic" or "claude".',
      ]);
  }
  if (skill || wanted.has('cursor')) {
    if (!request.description.trim())
      problems.push([
        'Skill và rule của Cursor cần một mô tả: agent dựa vào đó để biết khi nào dùng.',
        'Skills and Cursor rules need a description: the agent reads it to know when to use them.',
      ]);
    if (request.description.length > EXPORT_LIMITS.description)
      problems.push(['Mô tả dài quá 1024 ký tự.', 'The description is longer than 1,024 characters.']);
    if (/<[^>]+>/.test(request.description))
      problems.push(['Mô tả không được chứa thẻ XML.', 'The description must not contain XML tags.']);
  }
  return problems;
}

/**
 * The files to write, from the saved text. Each tool gets the body alone, with the frontmatter it needs.
 * A source that is already a skill keeps its other fields in skills; a Cursor rule keeps its own frontmatter in Cursor.
 */
export function buildExports(text: string, relativePath: string, request: ExportRequest): ExportFile[] {
  const front = splitFrontmatter(text.replace(/\r\n/g, '\n')),
    from = detectPlatform(relativePath);
  const body = front.body.replace(/^\n+/, '').replace(/\s*$/, '\n'),
    description = request.description.trim().replace(/\s*\n\s*/g, ' ');
  return EXPORTS.filter(e => request.formats.includes(e.id)).map(e => {
    let content = body;
    if (e.skill)
      content = `---\n${stringify({ ...(from === 'agent-skill' ? front.fields : {}), name: request.name, description }, { lineWidth: 0 })}---\n\n${body}`;
    else if (e.id === 'cursor')
      content =
        from === 'cursor' && front.raw
          ? `${front.raw}\n${body}`
          : `---\n${stringify({ description, alwaysApply: true }, { lineWidth: 0 })}---\n\n${body}`;
    return { format: e.id, path: e.path(request.name), content };
  });
}
