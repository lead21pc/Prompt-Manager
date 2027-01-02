import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileStats, WorkspaceError, WorkspaceStore } from './workspace';
import { VersionStore } from './versions';
import type { Installation, InstallationFile, InstallationState, InstallationTrace } from '../src/installation-types';

const LIMIT = 8 * 1024 * 1024;
const fail = (): never => {
  throw new WorkspaceError('Dữ liệu liên kết cài đặt không hợp lệ; không ghi đè.', 400);
};
function absolute(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 32768 ||
    /[\0\r\n]/.test(value) ||
    !path.isAbsolute(value)
  )
    fail();
  return path.resolve(value as string);
}
function paths(values: unknown): string[] {
  if (!Array.isArray(values) || values.length > 20) fail();
  const result = (values as unknown[]).map(absolute);
  if (new Set(result.map(p => (process.platform === 'win32' ? p.toLowerCase() : p))).size !== result.length) fail();
  return result;
}
function installation(value: any, workspaceId: string): Installation {
  if (
    !value ||
    typeof value.id !== 'string' ||
    !value.id ||
    value.workspaceId !== workspaceId ||
    typeof value.name !== 'string' ||
    !value.name.trim() ||
    value.name.length > 200 ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    fail();
  if (absolute(value.instructionPath) !== value.instructionPath) fail();
  const configPaths = paths(value.configPaths);
  if (configPaths.some((p, i) => p !== value.configPaths[i] || p.toLowerCase() === value.instructionPath.toLowerCase()))
    fail();
  const v = value.version;
  if (
    !v ||
    v.workspaceId !== workspaceId ||
    !['id', 'label', 'target', 'revisionId', 'relativePath'].every(k => typeof v[k] === 'string' && v[k]) ||
    !/^[a-f0-9]{64}$/.test(v.contentHash)
  )
    fail();
  return value;
}
function file(value: any) {
  if (!value || !['observed', 'missing', 'unreadable', 'blocked'].includes(value.status)) fail();
  if (absolute(value.path) !== value.path) fail();
  if (
    value.status === 'observed'
      ? !/^[a-f0-9]{64}$/.test(value.hash) || !Number.isSafeInteger(value.bytes) || value.bytes < 0
      : value.hash !== null || value.bytes !== null
  )
    fail();
}

/** Explicit paths only. No scanning of profiles, command execution or writes to installed files. */
export class InstallationStore {
  constructor(readonly store: WorkspaceStore) {}
  private prefix(workspaceId: string) {
    this.store.workspace(workspaceId);
    return `studio:m4:${workspaceId}:`;
  }
  private write(key: string, value: unknown) {
    this.store.db.prepare('INSERT INTO state(key,value) VALUES (?,?)').run(key, JSON.stringify(value));
  }
  list(workspaceId: string): InstallationState {
    const prefix = this.prefix(workspaceId),
      result: InstallationState = { installations: [], traces: [] };
    const rows = this.store.db
      .prepare('SELECT key,value FROM state WHERE substr(key,1,?)=? ORDER BY rowid DESC')
      .all(prefix.length, prefix) as { key: string; value: string }[];
    for (const row of rows) {
      try {
        const value = JSON.parse(row.value);
        if (row.key === prefix + 'installation:' + value.id)
          result.installations.push(installation(value, workspaceId));
        else if (row.key === prefix + 'trace:' + value.id) {
          installation(value.installation, workspaceId);
          if (
            typeof value.id !== 'string' ||
            !value.id ||
            value.workspaceId !== workspaceId ||
            !Number.isFinite(Date.parse(value.checkedAt)) ||
            !['same', 'changed', 'missing', 'unreadable', 'blocked'].includes(value.status)
          )
            fail();
          file(value.instruction);
          if (
            value.instruction.path !== value.installation.instructionPath ||
            !Array.isArray(value.configs) ||
            value.configs.length !== value.installation.configPaths.length ||
            !Array.isArray(value.matchingVersions)
          )
            fail();
          value.configs.forEach((v: any, i: number) => {
            file(v);
            if (v.path !== value.installation.configPaths[i]) fail();
          });
          value.matchingVersions.forEach((v: any) => {
            if (
              !v ||
              v.workspaceId !== workspaceId ||
              v.target !== value.installation.version.target ||
              !['id', 'label', 'target', 'revisionId', 'relativePath'].every(k => typeof v[k] === 'string' && v[k])
            )
              fail();
          });
          if (value.instruction.status !== 'observed' && value.matchingVersions.length) fail();
          const expected =
            value.instruction.status === 'observed'
              ? value.instruction.hash === value.installation.version.contentHash
                ? 'same'
                : 'changed'
              : value.instruction.status;
          if (value.status !== expected) fail();
          result.traces.push(value);
        } else fail();
      } catch {
        throw new WorkspaceError('Dữ liệu liên kết cài đặt hỏng; giữ nguyên dữ liệu, không reset.', 500);
      }
    }
    return result;
  }
  create(workspaceId: string, body: any): Installation {
    this.list(workspaceId);
    if (!body || typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 200) fail();
    const instructionPath = absolute(body.instructionPath),
      configPaths = paths(body.configPaths);
    if (configPaths.some(p => p.toLowerCase() === instructionPath.toLowerCase())) fail();
    const v = new VersionStore(this.store).list(workspaceId).find(v => v.id === body.versionId);
    if (!v) throw new WorkspaceError('Phiên bản không tồn tại trong workspace.', 404);
    // Read the immutable snapshot now, so a broken snapshot cannot become an expected installation.
    const revision = this.store.revision(v.revisionId);
    if (revision.stats.sha256 !== v.contentHash) throw new WorkspaceError('Snapshot phiên bản không khớp hash.', 500);
    const value: Installation = {
      id: randomUUID(),
      workspaceId,
      name: body.name.trim(),
      instructionPath,
      configPaths,
      createdAt: new Date().toISOString(),
      version: {
        id: v.id,
        label: v.label,
        target: v.target,
        revisionId: v.revisionId,
        relativePath: v.relativePath,
        workspaceId,
        contentHash: v.contentHash,
      },
    };
    this.write(this.prefix(workspaceId) + 'installation:' + value.id, value);
    return value;
  }
  remove(workspaceId: string, id: string) {
    const state = this.list(workspaceId);
    if (!state.installations.some(v => v.id === id))
      throw new WorkspaceError('Liên kết không tồn tại trong workspace.', 404);
    this.store.db.prepare('DELETE FROM state WHERE key=?').run(this.prefix(workspaceId) + 'installation:' + id);
    // Trace embeds its binding and version, so unlinking never erases historical evidence.
  }
  private observe(filename: string, instruction = false): InstallationFile {
    const result = (
      status: InstallationFile['status'],
      hash: string | null = null,
      bytes: number | null = null,
    ): InstallationFile => ({ path: filename, status, hash, bytes });
    const inside = (root: string, target: string) => {
      const rel = path.relative(root, target);
      return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
    };
    if (inside(path.resolve(this.store.directory), filename)) return result('blocked');
    try {
      let cursor = path.parse(filename).root;
      for (const part of path.relative(cursor, filename).split(path.sep)) {
        cursor = path.join(cursor, part);
        if (fs.lstatSync(cursor).isSymbolicLink()) return result('blocked');
      }
      const stat = fs.statSync(filename);
      if (!stat.isFile() || stat.size > LIMIT) return result('blocked');
      const fd = fs.openSync(filename, 'r');
      try {
        const before = fs.fstatSync(fd);
        if (!before.isFile() || before.size > LIMIT) return result('blocked');
        const buffer = Buffer.alloc(Math.min(before.size + 1, LIMIT + 1));
        let count = 0,
          read = 0;
        while (count < buffer.length && (read = fs.readSync(fd, buffer, count, buffer.length - count, null)))
          count += read;
        const after = fs.fstatSync(fd),
          currentFd = fs.openSync(filename, 'r');
        try {
          // Windows path stats can report dev=0; compare identities from handles consistently.
          const current = fs.fstatSync(currentFd);
          if (
            count !== before.size ||
            before.size !== after.size ||
            before.mtimeMs !== after.mtimeMs ||
            before.ctimeMs !== after.ctimeMs ||
            current.ino !== after.ino ||
            current.dev !== after.dev
          )
            return result('unreadable');
        } finally {
          fs.closeSync(currentFd);
        }
        const bytes = buffer.subarray(0, count);
        if (instruction) fileStats(bytes); // Same UTF-8/BOM rules as version snapshots.
        return result('observed', createHash('sha256').update(bytes).digest('hex'), count);
      } finally {
        fs.closeSync(fd);
      }
    } catch (error: any) {
      return result(error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 'missing' : 'unreadable');
    }
  }
  trace(workspaceId: string, id: string): InstallationTrace {
    const binding = this.list(workspaceId).installations.find(v => v.id === id);
    if (!binding) throw new WorkspaceError('Liên kết không tồn tại trong workspace.', 404);
    const instruction = this.observe(binding.instructionPath, true),
      configs = binding.configPaths.map(p => this.observe(p));
    const matchingVersions =
      instruction.status === 'observed'
        ? new VersionStore(this.store)
            .list(workspaceId)
            .filter(v => v.target === binding.version.target && v.contentHash === instruction.hash)
            .map(({ id, label, target, revisionId, relativePath, workspaceId }) => ({
              id,
              label,
              target,
              revisionId,
              relativePath,
              workspaceId,
            }))
        : [];
    const value: InstallationTrace = {
      id: randomUUID(),
      workspaceId,
      checkedAt: new Date().toISOString(),
      installation: binding,
      instruction,
      configs,
      matchingVersions,
      status:
        instruction.status === 'observed'
          ? instruction.hash === binding.version.contentHash
            ? 'same'
            : 'changed'
          : instruction.status,
    };
    this.write(this.prefix(workspaceId) + 'trace:' + value.id, value);
    return value;
  }
}
