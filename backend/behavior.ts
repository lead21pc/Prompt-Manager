// Behaviour tests of an AGENTS.md: the same tasks given to a coding agent with version A and with version B in a copy of a sample folder.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTS_FILE, BEHAVIOR_TOOLS, callAgent, EFFORTS } from './cli-provider';
import { WorkspaceError, WorkspaceStore } from './workspace';
import { judge, TEST_LIMITS } from '../src/agent-tests';
import type { AgentTest, BehaviorCall, BehaviorRun, BehaviorSource, Side } from '../src/agent-tests';
import type { ComparisonSource } from '../src/workspace-types';

const invalid = (message: string): never => { throw new WorkspaceError(message); };
/** A copy stays small, and leaves out what is not the project: history, installed packages, builds and secrets. */
export const COPY_LIMITS = { files: 2000, bytes: 50 * 1024 * 1024, file: 5 * 1024 * 1024 } as const;
const SKIPPED_FOLDERS = new Set(['.git', '.hg', '.svn', 'node_modules', '.venv', 'venv', '__pycache__', 'dist', 'build', 'out', 'target', '.next', '.cache',
  // Keys and logins kept in a project, and the tools' own settings and hooks, which would run inside the copy.
  '.ssh', '.aws', '.azure', '.gnupg', '.kube', '.docker', '.claude', '.codex', '.gemini', '.agents', '.cursor', '.vscode', '.idea']);
const SECRET = /^(\.env(\..*)?|\.npmrc|\.pypirc|\.netrc|id_(rsa|dsa|ecdsa|ed25519)(\.pub)?|.*\.(pem|key|p12|pfx|keystore|jks)|credentials(\..*)?|secrets?(\..*)?)$/i;
/** Instruction files of other tools at the top of the copy; only the AGENTS.md under test should speak. */
const OTHER_RULES = new Set(['agents.md', 'claude.md', 'gemini.md', 'agent.md', '.cursorrules', '.windsurfrules']);

/** Copies a sample folder for one call. Returns how many files went in and how many were left out. */
export function copySample(from: string, to: string) {
  let files = 0, bytes = 0, skipped = 0;
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const source = path.join(dir, entry.name), target = path.join(to, rel, entry.name), top = !rel;
      if (entry.isSymbolicLink()) { skipped++; continue; }
      if (entry.isDirectory()) { if (SKIPPED_FOLDERS.has(entry.name.toLowerCase())) { skipped++; continue; } fs.mkdirSync(target, { recursive: true }); walk(source, path.join(rel, entry.name)); continue; }
      if (!entry.isFile()) continue;
      if (SECRET.test(entry.name) || (top && OTHER_RULES.has(entry.name.toLowerCase()))) { skipped++; continue; }
      const size = fs.statSync(source).size;
      if (size > COPY_LIMITS.file) { skipped++; continue; }
      if (++files > COPY_LIMITS.files || (bytes += size) > COPY_LIMITS.bytes) invalid(`Thư mục mẫu quá lớn: hơn ${COPY_LIMITS.files} file hoặc 50 MB sau khi bỏ qua .git, node_modules và thư mục build. Hãy chọn một thư mục nhỏ hơn.`);
      fs.copyFileSync(source, target);
    }
  };
  walk(from, '');
  return { files, skipped };
}

type Stored = Omit<BehaviorRun, 'calls'> & { leftSource: ComparisonSource; rightSource: ComparisonSource; sampleWorkspaceId: string | null };

export class BehaviorStore {
  constructor(readonly store: WorkspaceStore) {}
  /** Freezes the two versions, the cases and the agent of a run. Nothing is sent to the agent yet. */
  create(body: any): BehaviorRun {
    if (!body || typeof body !== 'object') invalid('Yêu cầu test hành vi không hợp lệ.');
    const { left, right, leftHash, rightHash, provider, model, effort, attempts, tests, sampleWorkspaceId = null, setName = '', setPath = '' } = body;
    if (!BEHAVIOR_TOOLS.includes(provider)) invalid('Test hành vi chỉ chạy bằng Claude Code, Codex CLI hoặc Antigravity.');
    if (typeof model !== 'string' || !model || model.length > 200) invalid('Thiếu model.');
    if (effort !== undefined && !EFFORTS.includes(effort)) invalid('Mức reasoning không hợp lệ.');
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > TEST_LIMITS.attempts) invalid(`Số lần chạy mỗi tình huống phải từ 1 đến ${TEST_LIMITS.attempts}.`);
    const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max;
    if (!Array.isArray(tests) || !tests.length || tests.length > TEST_LIMITS.tests || !tests.every((t: any) => t && text(t.title, TEST_LIMITS.title) && text(t.task, TEST_LIMITS.task) && t.task.trim()
      && [t.must, t.never].every(list => Array.isArray(list) && list.length <= TEST_LIMITS.words && list.every((w: unknown) => text(w, TEST_LIMITS.word))))) invalid('Bộ test hành vi không hợp lệ.');
    if (!text(setName, 300) || !text(setPath, 1000)) invalid('Bộ test hành vi không hợp lệ.');
    if ([left, right].some(s => !s || s.kind === 'text')) invalid('Test hành vi cần hai bản đã lưu; văn bản dán không làm bằng chứng được.');
    const a = this.side(left, leftHash), b = this.side(right, rightHash);
    const workspaceId = this.store.document(b.documentId).workspaceId;
    let sample: BehaviorRun['sample'] = null;
    if (sampleWorkspaceId !== null) {
      const root = this.store.workspace(sampleWorkspaceId).rootPath, probe = fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-manager-sample-'));
      try { const copied = copySample(root, probe); sample = { name: path.basename(root), ...copied }; } finally { fs.rmSync(probe, { recursive: true, force: true, maxRetries: 3 }); }
    }
    const run: Stored = { id: crypto.randomUUID(), workspaceId, left: a, right: b, leftSource: left, rightSource: right, sampleWorkspaceId, setName, setPath, sample, provider, model, ...(effort ? { effort } : {}),
      attempts, tests: tests.map((t: AgentTest) => ({ title: t.title, task: t.task, must: [...t.must], never: [...t.never] })), createdAt: new Date().toISOString() };
    this.store.db.prepare('INSERT INTO behavior_runs VALUES (?, ?, ?, ?, ?, ?)').run(run.id, workspaceId, a.contentHash, b.contentHash, JSON.stringify(run), run.createdAt);
    return this.run(run.id);
  }
  private side(source: ComparisonSource, expected: unknown): BehaviorSource {
    const { provenance } = this.store.comparisonSource(source);
    if (provenance.contentHash !== expected) throw new WorkspaceError('Bản A hoặc B đã thay đổi; hãy so sánh lại rồi chạy test.', 409);
    return { documentId: provenance.documentId, relativePath: provenance.relativePath, contentHash: provenance.contentHash, ...(provenance.revisionId ? { revisionId: provenance.revisionId } : {}) };
  }
  private stored(id: string): Stored {
    const row = this.store.db.prepare('SELECT data FROM behavior_runs WHERE id=?').get(id) as { data: string } | undefined;
    if (!row) throw new WorkspaceError('Không tìm thấy lần chạy test.', 404);
    return JSON.parse(row.data);
  }
  run(id: string): BehaviorRun {
    const { leftSource: _l, rightSource: _r, sampleWorkspaceId: _s, ...run } = this.stored(id);
    const calls = (this.store.db.prepare('SELECT data FROM behavior_calls WHERE runId=? ORDER BY attempt, test, side').all(id) as { data: string }[]).map(r => JSON.parse(r.data) as BehaviorCall);
    return { ...run, calls };
  }
  /** Runs of a pair, newest first; without a pair, every run of the folder. */
  runs(workspaceId: string, leftHash?: string, rightHash?: string): BehaviorRun[] {
    this.store.workspace(workspaceId);
    const rows = (leftHash && rightHash
      ? this.store.db.prepare('SELECT id FROM behavior_runs WHERE workspaceId=? AND leftHash=? AND rightHash=? ORDER BY createdAt DESC LIMIT 20').all(workspaceId, leftHash, rightHash)
      : this.store.db.prepare('SELECT id FROM behavior_runs WHERE workspaceId=? ORDER BY createdAt DESC LIMIT 50').all(workspaceId)) as { id: string }[];
    return rows.map(r => this.run(r.id));
  }
  /** One attempt of one case on one version: a fresh copy of the sample, the version written as AGENTS.md, the agent asked, its answer scored and kept. */
  async call(id: string, body: any, signal?: AbortSignal): Promise<BehaviorCall> {
    const run = this.stored(id), { test, side, attempt } = body || {};
    if (!Number.isInteger(test) || test < 0 || test >= run.tests.length || !['a', 'b'].includes(side) || !Number.isInteger(attempt) || attempt < 1 || attempt > run.attempts) invalid('Lần gọi test không hợp lệ.');
    const source = side === 'a' ? run.leftSource : run.rightSource, expected = side === 'a' ? run.left.contentHash : run.right.contentHash;
    const { content, provenance } = this.store.comparisonSource(source);
    if (provenance.contentHash !== expected) throw new WorkspaceError('Bản A hoặc B đã thay đổi từ lúc bắt đầu chạy; hãy so sánh lại rồi chạy test mới.', 409);
    // Windows can name the temporary folder by its short 8.3 name; Claude Code then takes every file in it for one outside the project and waits for approval.
    const cwd = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'prompt-manager-behavior-'))), start = performance.now();
    try {
      if (run.sampleWorkspaceId) copySample(this.store.workspace(run.sampleWorkspaceId).rootPath, cwd);
      fs.writeFileSync(path.join(cwd, AGENTS_FILE), content);
      const result = await callAgent(run.provider, run.model, run.tests[test].task, cwd, { effort: run.effort, signal });
      if (signal?.aborted) invalid('Đã dừng lần gọi test.');
      const answer = result.success ? result.text.slice(0, 100000) : '';
      const call: BehaviorCall = { test, side, attempt, ok: result.success && judge(run.tests[test], answer).ok, answer, ...(result.success ? {} : { error: result.error }),
        seconds: Math.round((performance.now() - start) / 100) / 10, ...(result.usage?.input !== undefined ? { input: result.usage.input } : {}), ...(result.usage?.output !== undefined ? { output: result.usage.output } : {}), at: new Date().toISOString() };
      this.store.db.prepare('INSERT OR REPLACE INTO behavior_calls VALUES (?, ?, ?, ?, ?)').run(id, test, side, attempt, JSON.stringify(call));
      return call;
    } finally { fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }); }
  }
}
