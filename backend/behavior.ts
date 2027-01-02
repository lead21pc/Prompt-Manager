// Behaviour tests of an AGENTS.md: the same tasks given to a coding agent with version A and with version B in a copy of a sample folder.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { AGENTS_FILE, BEHAVIOR_TOOLS, callAgent, EFFORTS, findCli, isCli, removeFolder } from './cli-provider';
import { callProvider, TRUNCATED_ERROR } from './execution';
import { TrialStore } from './trial';
import { WorkspaceError, WorkspaceStore } from './workspace';
import { judge, parseCriteria, TEST_LIMITS } from '../src/agent-tests';
import type { AgentTest, BehaviorCall, BehaviorRun, BehaviorSource, Side } from '../src/agent-tests';
import type { TrialManifest } from '../src/trial-types';
import type { AIIntegrationState } from '../src/types';
import type { ComparisonSource, ComparisonProvenance } from '../src/workspace-types';

const invalid = (message: string): never => {
  throw new WorkspaceError(message);
};
/** The same expressions are scored by the server too; a regex must not hold its event loop indefinitely. */
export function judgeAnswer(test: Pick<AgentTest, 'must' | 'never'>, answer: string) {
  try {
    return runInNewContext('judge(test, answer)', { judge, test, answer }, { timeout: 1000 }) as ReturnType<
      typeof judge
    >;
  } catch (error: any) {
    if (error.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT')
      throw new WorkspaceError('Phép soát regex mất quá nhiều thời gian và đã dừng. Hãy viết regex đơn giản hơn.');
    throw error;
  }
}
/** A copy stays small, and leaves out what is not the project: history, installed packages, builds and secrets. */
export const COPY_LIMITS = { files: 2000, bytes: 50 * 1024 * 1024, file: 5 * 1024 * 1024 } as const;
const SKIPPED_FOLDERS = new Set([
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  '.venv',
  'venv',
  '__pycache__',
  'dist',
  'build',
  'out',
  'target',
  '.next',
  '.cache',
  // Keys and logins kept in a project, and the tools' own settings and hooks, which would run inside the copy.
  '.ssh',
  '.aws',
  '.azure',
  '.gnupg',
  '.kube',
  '.docker',
  '.claude',
  '.codex',
  '.gemini',
  '.agents',
  '.cursor',
  '.vscode',
  '.idea',
]);
const SECRET =
  /^(\.env(\..*)?|\.npmrc|\.pypirc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|.*\.(pem|key|p12|pfx|keystore|jks)|credentials(\..*)?|secrets?(\..*)?)$/i;
/** Instruction files of other tools at the top of the copy; only the AGENTS.md under test should speak. */
const OTHER_RULES = new Set(['agents.md', 'claude.md', 'gemini.md', 'agent.md', '.cursorrules', '.windsurfrules']);

/** Copies a sample folder for one call. Returns how many files went in and how many were left out. */
export function copySample(from: string, to: string) {
  let files = 0,
    bytes = 0,
    skipped = 0;
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const source = path.join(dir, entry.name),
        target = path.join(to, rel, entry.name),
        top = !rel;
      if (entry.isSymbolicLink()) {
        skipped++;
        continue;
      }
      if (entry.isDirectory()) {
        if (SKIPPED_FOLDERS.has(entry.name.toLowerCase())) {
          skipped++;
          continue;
        }
        fs.mkdirSync(target, { recursive: true });
        walk(source, path.join(rel, entry.name));
        continue;
      }
      if (!entry.isFile()) continue;
      if (SECRET.test(entry.name) || (top && OTHER_RULES.has(entry.name.toLowerCase()))) {
        skipped++;
        continue;
      }
      const size = fs.statSync(source).size;
      if (size > COPY_LIMITS.file) {
        skipped++;
        continue;
      }
      if (++files > COPY_LIMITS.files || (bytes += size) > COPY_LIMITS.bytes)
        invalid(
          `Thư mục mẫu quá lớn: hơn ${COPY_LIMITS.files} file hoặc 50 MB sau khi bỏ qua .git, node_modules và thư mục build. Hãy chọn một thư mục nhỏ hơn.`,
        );
      fs.copyFileSync(source, target);
    }
  };
  walk(from, '');
  return { files, skipped };
}

/** Hash the actual copy, including names and empty folders, rather than rereading a live source. */
function sampleHash(folder: string) {
  const hash = crypto.createHash('sha256');
  const walk = (directory: string, relative = '') => {
    for (const entry of fs
      .readdirSync(directory, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const name = `${relative}${entry.name}`,
        full = path.join(directory, entry.name);
      hash.update(JSON.stringify([entry.isDirectory() ? 'directory' : 'file', name]));
      if (entry.isDirectory()) walk(full, `${name}/`);
      else {
        const bytes = fs.readFileSync(full);
        hash.update(`${bytes.length}:`).update(bytes);
      }
    }
  };
  walk(folder);
  return hash.digest('hex');
}

type Stored = Omit<BehaviorRun, 'calls'> & {
  /** Absent in a manifest run, whose versions are the frozen texts of its manifest. */
  leftSource?: ComparisonSource;
  rightSource?: ComparisonSource;
  sampleWorkspaceId: string | null;
  sampleHash?: string;
};
const frozen = ({ documentId, relativePath, contentHash, revisionId }: ComparisonProvenance): BehaviorSource => ({
  documentId,
  relativePath,
  contentHash,
  ...(revisionId ? { revisionId } : {}),
});

export class BehaviorStore {
  constructor(
    readonly store: WorkspaceStore,
    readonly aiState: () => AIIntegrationState = () => ({ providers: {} }),
  ) {}
  /** Copies a registered folder once to name and fingerprint it; each call copies it again and must find the same bytes. */
  private sample(sampleWorkspaceId: string | null) {
    if (sampleWorkspaceId === null) return { sample: null, fingerprint: undefined };
    const root = this.store.workspace(sampleWorkspaceId).rootPath,
      probe = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-manager-sample-'));
    try {
      const copied = copySample(root, probe);
      return { sample: { name: path.basename(root), ...copied }, fingerprint: sampleHash(probe) };
    } finally {
      fs.rmSync(probe, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  private insert(run: Stored) {
    this.store.db
      .prepare('INSERT INTO behavior_runs VALUES (?, ?, ?, ?, ?, ?)')
      .run(run.id, run.workspaceId, run.left.contentHash, run.right.contentHash, JSON.stringify(run), run.createdAt);
    return this.run(run.id);
  }
  /**
   * Freezes a run of a prepared trial manifest: its two versions, its scenario as the one case, and the route, tool or
   * provider, model and level of its configuration. The manifest stays as it is. Nothing is sent to a model yet.
   */
  fromManifest(workspaceId: string, body: any): BehaviorRun {
    if (!body || typeof body !== 'object') invalid('Yêu cầu chạy phiên thử không hợp lệ.');
    const { manifestId, attempts } = body;
    if (typeof manifestId !== 'string' || !manifestId) invalid('Thiếu manifest.');
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > TEST_LIMITS.attempts)
      invalid(`Số lần chạy phải từ 1 đến ${TEST_LIMITS.attempts}.`);
    const manifest = new TrialStore(this.store).manifest(workspaceId, manifestId),
      { config, scenario } = manifest;
    if (config.kind !== 'agents' || (config.route !== 'cli' && config.route !== 'api'))
      invalid('Chỉ chạy được cấu hình AGENTS.md qua CLI hoặc API; tuyến trình duyệt chưa có.');
    const route = config.route as 'cli' | 'api',
      provider = config.provider,
      model = config.model,
      effort = config.effort || undefined;
    if (effort !== undefined && !EFFORTS.includes(effort)) invalid('Mức reasoning không hợp lệ.');
    if (route === 'cli') {
      if (!BEHAVIOR_TOOLS.includes(provider))
        invalid('Tuyến CLI chỉ chạy bằng claude-cli, codex-cli hoặc agy-cli. Chọn lại provider trong cấu hình.');
      if (!findCli(provider)) invalid(`Không tìm thấy công cụ ${provider} trên máy này.`);
    } else {
      const settings = this.aiState().providers[provider],
        key = settings?.apiKey || (provider === 'gemini' ? process.env.GEMINI_API_KEY : '');
      if (isCli(provider) || !settings)
        invalid(`Provider ${provider} không có trong Cài đặt AI. Chọn lại provider trong cấu hình.`);
      if (settings.enabled === false) invalid(`Provider ${provider} đang tắt trong Cài đặt AI.`);
      if (!['lmstudio', 'ollama'].includes(provider) && (!key || key === 'not-needed'))
        invalid(`Provider ${provider} chưa có API key.`);
    }
    const criteria = parseCriteria(scenario.expected, scenario.name),
      { sample, fingerprint } = this.sample(
        route === 'cli' && config.sampleWorkspaceId ? config.sampleWorkspaceId : null,
      );
    return this.insert({
      id: crypto.randomUUID(),
      workspaceId,
      manifestId: manifest.id,
      route,
      left: frozen(manifest.left.provenance),
      right: frozen(manifest.right.provenance),
      sampleWorkspaceId: sample ? config.sampleWorkspaceId : null,
      ...(fingerprint ? { sampleHash: fingerprint } : {}),
      setName: manifest.name,
      setPath: '',
      sample,
      provider,
      model,
      ...(effort ? { effort } : {}),
      attempts,
      tests: [
        {
          title: scenario.name.slice(0, TEST_LIMITS.title),
          task: scenario.task,
          must: criteria.must,
          never: criteria.never,
        },
      ],
      createdAt: new Date().toISOString(),
    });
  }
  /** Runs of one manifest, newest first. */
  manifestRuns(workspaceId: string, manifestId: string): BehaviorRun[] {
    this.store.workspace(workspaceId);
    const rows = this.store.db
      .prepare(
        "SELECT id FROM behavior_runs WHERE workspaceId=? AND json_extract(data,'$.manifestId')=? ORDER BY createdAt DESC LIMIT 50",
      )
      .all(workspaceId, manifestId) as { id: string }[];
    return rows.map(r => this.run(r.id));
  }
  /** Freezes the two versions, the cases and the agent of a run. Nothing is sent to the agent yet. */
  create(body: any): BehaviorRun {
    if (!body || typeof body !== 'object') invalid('Yêu cầu test hành vi không hợp lệ.');
    const {
      left,
      right,
      leftHash,
      rightHash,
      provider,
      model,
      effort,
      attempts,
      tests,
      sampleWorkspaceId = null,
      setName = '',
      setPath = '',
    } = body;
    if (!BEHAVIOR_TOOLS.includes(provider))
      invalid('Test hành vi chỉ chạy bằng Claude Code, Codex CLI hoặc Antigravity.');
    if (typeof model !== 'string' || !model || model.length > 200) invalid('Thiếu model.');
    if (effort !== undefined && !EFFORTS.includes(effort)) invalid('Mức reasoning không hợp lệ.');
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > TEST_LIMITS.attempts)
      invalid(`Số lần chạy mỗi tình huống phải từ 1 đến ${TEST_LIMITS.attempts}.`);
    const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max;
    if (
      !Array.isArray(tests) ||
      !tests.length ||
      tests.length > TEST_LIMITS.tests ||
      !tests.every(
        (t: any) =>
          t &&
          text(t.title, TEST_LIMITS.title) &&
          text(t.task, TEST_LIMITS.task) &&
          t.task.trim() &&
          [t.must, t.never].every(
            list =>
              Array.isArray(list) &&
              list.length <= TEST_LIMITS.words &&
              list.every((w: unknown) => text(w, TEST_LIMITS.word)),
          ),
      )
    )
      invalid('Bộ test hành vi không hợp lệ.');
    if (!text(setName, 300) || !text(setPath, 1000)) invalid('Bộ test hành vi không hợp lệ.');
    if ([left, right].some(s => !s || s.kind === 'text'))
      invalid('Test hành vi cần hai bản đã lưu; văn bản dán không làm bằng chứng được.');
    const a = this.side(left, leftHash),
      b = this.side(right, rightHash);
    const workspaceId = this.store.document(b.documentId).workspaceId;
    const { sample, fingerprint } = this.sample(sampleWorkspaceId);
    return this.insert({
      id: crypto.randomUUID(),
      workspaceId,
      left: a,
      right: b,
      leftSource: left,
      rightSource: right,
      sampleWorkspaceId,
      ...(fingerprint ? { sampleHash: fingerprint } : {}),
      setName,
      setPath,
      sample,
      provider,
      model,
      ...(effort ? { effort } : {}),
      attempts,
      tests: tests.map((t: AgentTest) => ({ title: t.title, task: t.task, must: [...t.must], never: [...t.never] })),
      createdAt: new Date().toISOString(),
    });
  }
  private side(source: ComparisonSource, expected: unknown): BehaviorSource {
    const { provenance } = this.store.comparisonSource(source);
    if (provenance.contentHash !== expected)
      throw new WorkspaceError('Bản A hoặc B đã thay đổi; hãy so sánh lại rồi chạy test.', 409);
    return {
      documentId: provenance.documentId,
      relativePath: provenance.relativePath,
      contentHash: provenance.contentHash,
      ...(provenance.revisionId ? { revisionId: provenance.revisionId } : {}),
    };
  }
  private stored(id: string): Stored {
    const row = this.store.db.prepare('SELECT data FROM behavior_runs WHERE id=?').get(id) as
      { data: string } | undefined;
    if (!row) throw new WorkspaceError('Không tìm thấy lần chạy test.', 404);
    return JSON.parse(row.data);
  }
  run(id: string): BehaviorRun {
    const { leftSource: _l, rightSource: _r, sampleWorkspaceId: _s, sampleHash: _h, ...run } = this.stored(id);
    const calls = (
      this.store.db.prepare('SELECT data FROM behavior_calls WHERE runId=? ORDER BY attempt, test, side').all(id) as {
        data: string;
      }[]
    ).map(r => JSON.parse(r.data) as BehaviorCall);
    return { ...run, calls };
  }
  /** Runs of a pair, newest first; without a pair, every run of the folder. */
  runs(workspaceId: string, leftHash?: string, rightHash?: string): BehaviorRun[] {
    this.store.workspace(workspaceId);
    const rows = (
      leftHash && rightHash
        ? this.store.db
            .prepare(
              "SELECT id FROM behavior_runs WHERE workspaceId=? AND leftHash=? AND rightHash=? AND json_extract(data,'$.manifestId') IS NULL ORDER BY createdAt DESC LIMIT 20",
            )
            .all(workspaceId, leftHash, rightHash)
        : this.store.db
            .prepare(
              "SELECT id FROM behavior_runs WHERE workspaceId=? AND json_extract(data,'$.manifestId') IS NULL ORDER BY createdAt DESC LIMIT 50",
            )
            .all(workspaceId)
    ) as { id: string }[];
    return rows.map(r => this.run(r.id));
  }
  /** One attempt of one case on one version: a fresh copy of the sample, the version written as AGENTS.md, the agent asked, its answer scored and kept. */
  async call(id: string, body: any, signal?: AbortSignal): Promise<BehaviorCall> {
    const run = this.stored(id),
      { test, side, attempt } = body || {};
    if (
      !Number.isInteger(test) ||
      test < 0 ||
      test >= run.tests.length ||
      !['a', 'b'].includes(side) ||
      !Number.isInteger(attempt) ||
      attempt < 1 ||
      attempt > run.attempts
    )
      invalid('Lần gọi test không hợp lệ.');
    const content = this.content(run, side);
    if (run.route === 'api') return this.save(id, run, { test, side, attempt }, content, signal);
    // Windows can name the temporary folder by its short 8.3 name; Claude Code then takes every file in it for one outside the project and waits for approval.
    const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-manager-behavior-'))),
      start = performance.now();
    try {
      if (run.sampleWorkspaceId) {
        copySample(this.store.workspace(run.sampleWorkspaceId).rootPath, cwd);
        if (!run.sampleHash || sampleHash(cwd) !== run.sampleHash)
          throw new WorkspaceError(
            'Thư mục mẫu đã thay đổi hoặc lần chạy cũ chưa có dấu vân tay; hãy tạo lần chạy mới.',
            409,
          );
      }
      fs.writeFileSync(path.join(cwd, AGENTS_FILE), content);
      const result = await callAgent(run.provider, run.model, run.tests[test].task, cwd, {
        effort: run.effort,
        signal,
      });
      return this.record(id, run, { test, side, attempt }, result, start, signal);
    } finally {
      removeFolder(cwd);
    }
  }
  /** The text of one version: frozen in the manifest of a manifest run, otherwise the saved source, which must still hold the same bytes. */
  private content(run: Stored, side: Side) {
    if (run.manifestId) {
      const manifest: TrialManifest = new TrialStore(this.store).manifest(run.workspaceId, run.manifestId),
        frozenSide = side === 'a' ? manifest.left : manifest.right;
      if (frozenSide.provenance.contentHash !== (side === 'a' ? run.left : run.right).contentHash)
        throw new WorkspaceError('Manifest của lần chạy không khớp; không chạy tiếp.', 500);
      return frozenSide.content;
    }
    const { content, provenance } = this.store.comparisonSource((side === 'a' ? run.leftSource : run.rightSource)!);
    if (provenance.contentHash !== (side === 'a' ? run.left : run.right).contentHash)
      throw new WorkspaceError('Bản A hoặc B đã thay đổi từ lúc bắt đầu chạy; hãy so sánh lại rồi chạy test mới.', 409);
    return content;
  }
  /** An API call with the version as system instruction and the scenario's task as the person's message. */
  private async save(
    id: string,
    run: Stored,
    at: { test: number; side: Side; attempt: number },
    content: string,
    signal?: AbortSignal,
  ) {
    const start = performance.now(),
      result = await callProvider(
        {
          modelConfig: { provider: run.provider, modelName: run.model, ...(run.effort ? { effort: run.effort } : {}) },
          systemInstruction: content,
        },
        run.tests[at.test].task,
        this.aiState(),
        signal,
      );
    return this.record(id, run, at, result, start, signal);
  }
  /** Scores an answer and keeps it. A stopped call is not kept; a failed write keeps nothing and reports the error. */
  private record(
    id: string,
    run: Stored,
    { test, side, attempt }: { test: number; side: Side; attempt: number },
    result: Awaited<ReturnType<typeof callProvider>>,
    start: number,
    signal?: AbortSignal,
  ): BehaviorCall {
    if (signal?.aborted) invalid('Đã dừng lần gọi test.');
    const answer = result.success ? result.text.slice(0, 100000) : '',
      criteria = run.tests[test],
      // Only manifest runs: a tests file keeps how it has always been scored.
      unscored = !!run.manifestId && !criteria.must.length && !criteria.never.length,
      truncated = !!run.manifestId && !!result.truncated;
    let ok = false,
      error = result.success ? (truncated ? TRUNCATED_ERROR : undefined) : result.error;
    if (result.success && !truncated && !unscored)
      try {
        ok = judgeAnswer(criteria, answer).ok;
      } catch (e: any) {
        error = e.message;
      }
    const call: BehaviorCall = {
      test,
      side,
      attempt,
      ok,
      ...(unscored ? { unscored: true } : {}),
      ...(truncated ? { truncated: true } : {}),
      answer,
      ...(error ? { error } : {}),
      seconds: Math.round((performance.now() - start) / 100) / 10,
      ...(result.usage?.input !== undefined ? { input: result.usage.input } : {}),
      ...(result.usage?.output !== undefined ? { output: result.usage.output } : {}),
      at: new Date().toISOString(),
    };
    this.store.db
      .prepare('INSERT OR REPLACE INTO behavior_calls VALUES (?, ?, ?, ?, ?)')
      .run(id, test, side, attempt, JSON.stringify(call));
    return call;
  }
}
