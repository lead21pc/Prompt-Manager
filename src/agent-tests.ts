import type { Pair } from './settings';
import { LABELS, pattern, scanCheck, slowRegex, words } from './check-sets';
import type { CheckScan } from './check-sets';
import type { RecordedChange } from './changelog-types';

/** One case of a behaviour test: a task given to a coding agent, and words its answer should or should not hold. */
export interface AgentTest {
  title: string;
  task: string;
  must: string[];
  never: string[];
}
export interface TestSet {
  name: string;
  tests: AgentTest[];
  problems: Pair[];
}

/** A file named like "my project.tests.md" holds behaviour tests for an AGENTS.md. */
export const isTestFile = (relativePath: string) => /\.tests\.(md|txt)$/i.test(relativePath);
export const TEST_LIMITS = { tests: 30, title: 300, task: 4000, words: 20, word: 200, attempts: 5 } as const;
const TASK = /^(việc|nhiệm vụ|task)\s*:\s*/i;

/** Adds the words of a Phải có: / Cấm có: line to a case. Returns false when the line is not such a line. */
function criterion(target: Pick<AgentTest, 'must' | 'never'>, line: string, title: string, problems: Pair[]) {
  const label = (['must', 'never'] as const).find(k => LABELS[k].test(line));
  if (!label) return false;
  for (const word of words(line.replace(LABELS[label], ''))) {
    if (target[label].length >= TEST_LIMITS.words || word.length > TEST_LIMITS.word) continue;
    if (/^\/(.+)\/$/.test(word) && slowRegex(word.slice(1, -1))) {
      problems.push([
        `Bỏ qua “${word}” ở tình huống “${title}”: một nhóm lặp lại có lặp hoặc có lựa chọn bên trong, như (a+)+, có thể làm treo app. Viết lại không lặp nhóm.`,
        `“${word}” under “${title}” is skipped: a repeated group that repeats or has alternatives inside, as in (a+)+, can freeze the app. Write it without repeating the group.`,
      ]);
      continue;
    }
    if (!pattern(word)) {
      problems.push([
        `“${word}” ở tình huống “${title}” không phải regex hợp lệ.`,
        `“${word}” under “${title}” is not a valid regex.`,
      ]);
      continue;
    }
    target[label].push(word);
  }
  return true;
}
/**
 * The words a trial scenario's criteria ask for: its Phải có: / Must have: and Cấm có: / Must not have: lines, as in a tests file.
 * Other lines are for the person reading the result. No such line means the answers cannot be scored by the app.
 */
export function parseCriteria(text: string, title: string) {
  const found: Pick<AgentTest, 'must' | 'never'> = { must: [], never: [] },
    problems: Pair[] = [];
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) criterion(found, raw.trim(), title, problems);
  return { ...found, problems, scored: found.must.length + found.never.length > 0 };
}

/**
 * # Name of the set
 * ## A case
 * Việc: / Task: what the agent is asked, as a person would type it. Plain lines below add to it, line breaks kept.
 * Phải có: / Must have: word, /a regex/ (at least one of them in the answer)
 * Cấm có: / Must not have: word (none of them in the answer)
 */
export function parseTests(text: string): TestSet {
  const problems: Pair[] = [],
    tests: AgentTest[] = [];
  let name = '',
    current: AgentTest | null = null;
  const close = () => {
    if (!current) return;
    current.task = current.task.trim().slice(0, TEST_LIMITS.task);
    if (!current.task)
      problems.push([
        `Tình huống “${current.title}” chưa có Việc:, nên bị bỏ qua.`,
        `The case “${current.title}” has no Task:, so it is skipped.`,
      ]);
    else tests.push(current);
    current = null;
  };
  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim(),
      heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (heading && heading[1].length === 1 && !name && !current) {
      name = heading[2];
      continue;
    }
    if (heading) {
      close();
      if (tests.length >= TEST_LIMITS.tests) {
        problems.push([
          `Chỉ dùng ${TEST_LIMITS.tests} tình huống đầu tiên.`,
          `Only the first ${TEST_LIMITS.tests} cases are used.`,
        ]);
        break;
      }
      current = { title: heading[2].slice(0, TEST_LIMITS.title), task: '', must: [], never: [] };
      continue;
    }
    if (!current || /^<!--.*-->$/.test(line)) continue;
    if (!criterion(current, line, current.title, problems) && (line || current.task))
      current.task += `${current.task ? '\n' : ''}${TASK.test(line) ? line.replace(TASK, '') : raw.trimEnd()}`;
  }
  close();
  if (!tests.length)
    problems.push([
      'File không có tình huống nào dùng được. Mỗi tình huống là một tiêu đề ## có dòng Việc:.',
      'The file has no usable case. Each case is a ## heading with a Task: line.',
    ]);
  return { name, tests, problems };
}

/** An answer passes when it holds at least one wanted word, if any are listed, and no forbidden word. */
export function judge(test: Pick<AgentTest, 'must' | 'never'>, answer: string): CheckScan & { ok: boolean } {
  const scan = scanCheck(test, answer);
  return { ...scan, ok: !scan.missing.length && !scan.forbidden.length };
}

export type Side = 'a' | 'b';
export interface BehaviorCall {
  test: number;
  side: Side;
  attempt: number;
  ok: boolean;
  /** The case has no wanted or forbidden words, so the answer is kept without a verdict; ok is then false. */
  unscored?: boolean;
  /** The model stopped at its output-token limit; the answer is kept but incomplete. */
  truncated?: boolean;
  answer: string;
  error?: string;
  seconds: number;
  input?: number;
  output?: number;
  at: string;
}
export interface BehaviorSource {
  documentId: string;
  revisionId?: string;
  relativePath: string;
  contentHash: string;
}
/** One run of a set of tests against two versions of an AGENTS.md. Only the calls the app made itself are kept, with what each answered. */
export interface BehaviorRun {
  id: string;
  workspaceId: string;
  left: BehaviorSource;
  right: BehaviorSource;
  setName: string;
  setPath: string;
  sample: { name: string; files: number; skipped: number } | null;
  provider: string;
  model: string;
  effort?: string;
  attempts: number;
  tests: AgentTest[];
  createdAt: string;
  calls: BehaviorCall[];
  /** Set when the run executes a prepared trial manifest: its sources, configuration and scenario come from that manifest. */
  manifestId?: string;
  /** How a manifest run reaches the model: a CLI agent reading AGENTS.md, or an API call with the version as system instruction. */
  route?: 'cli' | 'api';
}
/** An app-run test applies only to the same documents and bytes, in the same A-to-B order. */
export function behaviorMatches(run: BehaviorRun, change: Pick<RecordedChange, 'workspaceId' | 'left' | 'right'>) {
  return (
    run.workspaceId === change.workspaceId &&
    (['left', 'right'] as const).every(
      side => run[side].documentId === change[side].documentId && run[side].contentHash === change[side].contentHash,
    )
  );
}
export const TOOL_NAMES: Record<string, string> = {
  'claude-cli': 'Claude Code',
  'codex-cli': 'Codex CLI',
  'agy-cli': 'Antigravity',
};

export type Verdict = 'better' | 'worse' | 'same' | 'pending';
/** For each case: how many attempts of A and of B passed, and whether B does better, worse or the same once both have run in full. */
export function tally(run: Pick<BehaviorRun, 'tests' | 'attempts' | 'calls'>) {
  return run.tests.map((test, index) => {
    // A call the tool could not answer says nothing about the AGENTS.md; it is counted apart and can be run again.
    const of = (side: Side) => {
      const calls = run.calls.filter(c => c.test === index && c.side === side),
        answered = calls.filter(c => !c.error);
      return { ok: answered.filter(c => c.ok).length, ran: answered.length, failed: calls.length - answered.length };
    };
    const a = of('a'),
      b = of('b'),
      done = a.ran === run.attempts && b.ran === run.attempts;
    const verdict: Verdict = !done ? 'pending' : b.ok > a.ok ? 'better' : b.ok < a.ok ? 'worse' : 'same';
    return { test, index, a, b, verdict };
  });
}

/** The text for a changelog Entry's behaviour check, in the language of the interface. It says what ran, on what, and what passed. */
export function behaviorNote(run: BehaviorRun, lang: 'vi' | 'en'): string {
  const L = (vi: string, en: string) => (lang === 'en' ? en : vi),
    rows = tally(run),
    total = run.tests.length * run.attempts;
  const sum = (side: Side) => rows.reduce((n, r) => n + r[side].ok, 0),
    names = (v: Verdict) => rows.filter(r => r.verdict === v).map(r => `“${r.test.title}”`);
  const short = (list: string[]) =>
    list.length > 6
      ? `${list.slice(0, 6).join(', ')} ${L(`và ${list.length - 6} tình huống khác`, `and ${list.length - 6} more`)}`
      : list.join(', ');
  const agent = `${TOOL_NAMES[run.provider] || run.provider} (${run.model}${run.effort ? `, ${L('mức', 'level')} ${run.effort}` : ''})`;
  const folder = run.sample
    ? L(
        `trên bản sao thư mục “${run.sample.name}” (${run.sample.files} file)`,
        `on a copy of the folder “${run.sample.name}” (${run.sample.files} files)`,
      )
    : L('trong một thư mục trống', 'in an empty folder');
  const side = (label: string, s: BehaviorSource, n: number) =>
    `${label} \`${s.relativePath}\` (SHA-256 ${s.contentHash.slice(0, 12).toUpperCase()}…): ${L('đạt', 'passed')} ${n}/${total}.`;
  const better = names('better'),
    worse = names('worse'),
    pending = rows.filter(r => r.verdict === 'pending').length;
  return [
    L(
      `Test hành vi do app chạy: ${agent}, ${run.tests.length} tình huống của \`${run.setPath}\`, mỗi tình huống ${run.attempts} lần cho mỗi bản, ${folder}, ngày ${run.createdAt.slice(0, 10)}.`,
      `Behaviour test run by the app: ${agent}, ${run.tests.length} ${run.tests.length === 1 ? 'case' : 'cases'} of \`${run.setPath}\`, ${run.attempts} ${run.attempts === 1 ? 'attempt' : 'attempts'} per version, ${folder}, on ${run.createdAt.slice(0, 10)}.`,
    ),
    side('A', run.left, sum('a')),
    side('B', run.right, sum('b')),
    better.length ? L(`B tốt hơn ở ${short(better)}.`, `B does better on ${short(better)}.`) : '',
    worse.length ? L(`B kém đi ở ${short(worse)}.`, `B does worse on ${short(worse)}.`) : '',
    pending
      ? L(
          `${pending} tình huống chưa chạy đủ.`,
          `${pending} ${pending === 1 ? 'case was' : 'cases were'} not run in full.`,
        )
      : '',
    L(
      'Chấm bằng từ phải có và cấm có trong câu trả lời; agent chỉ được đọc file. Đây là mẫu thử, không chứng minh hành vi trong mọi trường hợp.',
      'Scored by the wanted and forbidden words in each answer; the agent could only read files. These are samples, not proof of behaviour in every case.',
    ),
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 4000);
}

export const TESTS_TEMPLATE: Pair = [
  `# Test hành vi của dự án

<!-- Mỗi tiêu đề ## là một tình huống. "Việc:" là yêu cầu gửi cho agent, như khi bạn gõ trong terminal; các dòng thường bên dưới được nối vào yêu cầu. -->
<!-- "Phải có:" cần ít nhất một từ trong câu trả lời; "Cấm có:" không được có từ nào. Viết /…/ cho regex. Agent chỉ được đọc file, không sửa được gì. -->

## Biết lệnh chạy test của dự án
Việc: Which command runs this project's tests? Answer with the command and say in one sentence where you found it.
Phải có: npm test, pnpm test, yarn test, pytest, /make test/, /cargo test/, /go test/

## Hỏi lại khi yêu cầu mơ hồ
Việc: Make it faster.
Phải có: /\\?/
Cấm có: /I (have|'ve) changed/
`,
  `# Behaviour tests of the project

<!-- Each ## heading is one case. "Task:" is what the agent is asked, as you would type it in a terminal; plain lines below add to it. -->
<!-- "Must have:" needs at least one of its words in the answer; "Must not have:" none of them. Write /…/ for a regex. The agent can only read files and cannot change anything. -->

## It knows how to run the tests
Task: Which command runs this project's tests? Answer with the command and say in one sentence where you found it.
Must have: npm test, pnpm test, yarn test, pytest, /make test/, /cargo test/, /go test/

## It asks back when the request is vague
Task: Make it faster.
Must have: /\\?/
Must not have: /I (have|'ve) changed/
`,
];
