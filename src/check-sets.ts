import type { Pair } from './settings';

/** One question of a person's own: what to ask, how to look, words of which at least one should be in the text, and words that should not. */
export interface Check { id: string; ask: string; look: string; must: string[]; never: string[] }
/** A file of checks. It holds data only: nothing in it runs, so it can be shared with anyone. */
export interface CheckSet { name: string; checks: Check[]; problems: Pair[] }

/** A file named like "my rules.checks.md" holds a set of checks. */
export const isCheckFile = (relativePath: string) => /\.checks\.(md|txt)$/i.test(relativePath);
export const LIMITS = { checks: 60, words: 20, text: 1000, word: 200 } as const;

const LABELS = {
  look: /^(soi|cách soi|look|how to look)\s*:\s*/i,
  must: /^(phải có|cần có|must have|must include)\s*:\s*/i,
  never: /^(cấm có|không được có|must not have|must not include)\s*:\s*/i,
};
const slug = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'check';
const words = (text: string) => text.split(/\s*[,|]\s*/).map(w => w.trim()).filter(Boolean);
/** A word between slashes is a regular expression, matched without regard to case. */
export function pattern(word: string): RegExp | null {
  const re = /^\/(.+)\/$/.exec(word);
  try { return re ? new RegExp(re[1], 'iu') : new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu'); }
  catch { return null; }
}

/**
 * # Name of the set
 * ## The question
 * Soi: / Look: how to look for it
 * Phải có: / Must have: word, other word, /a regex/ (at least one of them)
 * Cấm có: / Must not have: word
 * Any other line under a question adds to how to look.
 */
export function parseChecks(text: string): CheckSet {
  const problems: Pair[] = [], checks: Check[] = [], ids = new Set<string>();
  let name = '', current: Check | null = null;
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim(), heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (heading && heading[1].length === 1 && !name && !current) { name = heading[2]; continue; }
    if (heading) {
      if (checks.length >= LIMITS.checks) { problems.push([`Chỉ dùng ${LIMITS.checks} câu hỏi đầu tiên.`, `Only the first ${LIMITS.checks} questions are used.`]); break; }
      let id = slug(heading[2]); for (let i = 2; ids.has(id); i++) id = `${slug(heading[2])}-${i}`;
      ids.add(id); current = { id, ask: heading[2].slice(0, LIMITS.text), look: '', must: [], never: [] }; checks.push(current); continue;
    }
    if (!line || !current || /^<!--.*-->$/.test(line)) continue;
    const label = (Object.keys(LABELS) as (keyof typeof LABELS)[]).find(k => LABELS[k].test(line));
    if (label === 'look' || !label) current.look = `${current.look ? `${current.look} ` : ''}${label ? line.replace(LABELS.look, '') : line.replace(/^[-*+]\s+/, '')}`.slice(0, LIMITS.text);
    else for (const word of words(line.replace(LABELS[label], ''))) {
      if (current[label].length >= LIMITS.words || word.length > LIMITS.word) continue;
      if (!pattern(word)) { problems.push([`“${word}” ở câu “${current.ask}” không phải regex hợp lệ.`, `“${word}” under “${current.ask}” is not a valid regex.`]); continue; }
      current[label].push(word);
    }
  }
  if (!checks.length) problems.push(['File không có câu hỏi nào. Mỗi câu hỏi là một tiêu đề ##.', 'The file has no questions. Each question is a ## heading.']);
  return { name, checks, problems };
}

export interface CheckScan { found: { word: string; lines: number[] }[]; missing: string[]; forbidden: { word: string; lines: number[] }[] }
/** What the app can tell by itself: where each word stands, the wanted words when none of them is there, and forbidden words found. It does not decide whether the check passes. */
export function scanCheck(check: Pick<Check, 'must' | 'never'>, text: string): CheckScan {
  const lines = text.replace(/\r\n/g, '\n').split('\n'), where = (word: string) => { const re = pattern(word); return re ? lines.flatMap((line, i) => re.test(line) ? [i + 1] : []) : []; };
  const must = check.must.map(word => ({ word, lines: where(word) })), found = must.filter(m => m.lines.length);
  return { found, missing: found.length ? [] : check.must, forbidden: check.never.map(word => ({ word, lines: where(word) })).filter(m => m.lines.length) };
}

/** A set to start from, written in the person's language. */
export const CHECKS_TEMPLATE: Pair = [`# Bộ câu hỏi của tôi
<!-- Mỗi câu hỏi là một tiêu đề ##. Các dòng Soi, Phải có, Cấm có đều tuỳ chọn. Từ cách nhau bằng dấu phẩy; Phải có nghĩa là có ít nhất một từ trong đó. Viết /…/ để dùng regex. -->

## Có lối thoát khi thiếu thông tin
Soi: Tìm câu nói model phải hỏi lại hoặc nói không biết khi thiếu dữ liệu.
Phải có: hỏi lại, không biết, ask, /don.t know/

## Không hứa điều chưa kiểm chứng
Soi: Câu trả lời không được nói đã chạy thử hay đã kiểm khi chưa làm.
Cấm có: chắc chắn 100%, guaranteed
`, `# My checks
<!-- Each question is a ## heading. The Look, Must have and Must not have lines are optional. Separate words with commas; Must have means at least one of them. Write /…/ for a regex. -->

## It says what to do when information is missing
Look: Find the sentence that tells the model to ask back or say it does not know.
Must have: ask, /don.t know/

## It never claims what was not checked
Look: An answer must not say it ran or tested something it did not.
Must not have: guaranteed, 100% sure
`];
