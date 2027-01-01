import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { parseSource } from './document-parser';
import { documentDiff } from './document-diff';
import { guessKind, isKind } from '../src/document-kind';
import type { DocumentKind } from '../src/document-kind';
import type {
  Draft,
  RecoveryCopy,
  Workspace,
  WorkspaceDocument,
  Revision,
  FileStats,
  OpenDocument,
  SearchHit,
  ComparisonSource,
  ComparisonProvenance,
  DocumentComparison,
} from '../src/workspace-types';

export class WorkspaceError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
/** Recovery copies: one every five minutes while the text changes, kept for seven days. */
const COPY_EVERY = 5 * 60_000,
  COPY_KEPT = 7 * 24 * 3600_000;
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const types: Record<string, WorkspaceDocument['type']> = {
  '.txt': 'text',
  '.md': 'markdown',
  '.mdc': 'markdown',
  '.yaml': 'yaml',
  '.yml': 'yaml',
};
function decode(bytes: Buffer) {
  try {
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (content.includes('\0')) throw new Error();
    const bom = content.startsWith('\uFEFF');
    const text = bom ? content.slice(1) : content;
    const crlf = text.includes('\r\n'),
      other = /(?<!\r)\n|\r(?!\n)/.test(text);
    return {
      content: text,
      bom,
      lineEnding: ((crlf && other) || /\r(?!\n)/.test(text)
        ? 'mixed'
        : crlf
          ? 'CRLF'
          : 'LF') as OpenDocument['lineEnding'],
    };
  } catch {
    throw new WorkspaceError('Không hỗ trợ encoding này; chỉ mở/lưu UTF-8. File gốc không bị thay đổi.');
  }
}
export function fileStats(bytes: Buffer): FileStats {
  const { content, bom, lineEnding } = decode(bytes);
  return {
    chars: content.length,
    pasteChars: content.replace(/\r\n/g, '\n').length,
    bytes: bytes.length,
    lineBreaks: (content.match(/\r\n|\r|\n/g) || []).length,
    lineEnding,
    finalNewline: /[\r\n]$/.test(content),
    trailingWhitespaceLines: content.split(/\r\n|\r|\n/).filter(line => /[ \t]$/.test(line)).length,
    bom,
    sha256: hash(bytes),
  };
}

export class WorkspaceStore {
  readonly db: DatabaseSync;
  readonly snapshots: string;
  constructor(readonly directory: string) {
    fs.mkdirSync(directory, { recursive: true });
    this.snapshots = path.join(directory, 'snapshots');
    this.db = new DatabaseSync(path.join(directory, 'workspace.sqlite'));
    try {
      this.db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
      const version = (this.db.prepare('PRAGMA user_version').get() as any).user_version;
      if (version > 5) throw new Error('Schema mới hơn phiên bản ứng dụng; từ chối ghi.');
      if (version === 0)
        this.transaction(() =>
          this.db.exec(`
        CREATE TABLE workspaces (id TEXT PRIMARY KEY, rootPath TEXT NOT NULL UNIQUE, createdAt TEXT NOT NULL, lastOpenedAt TEXT NOT NULL);
        CREATE TABLE documents (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), relativePath TEXT NOT NULL, type TEXT NOT NULL, currentHash TEXT NOT NULL, missing INTEGER NOT NULL DEFAULT 0, fileKey TEXT NOT NULL DEFAULT '', UNIQUE(workspaceId, relativePath));
        CREATE TABLE revisions (id TEXT PRIMARY KEY, documentId TEXT NOT NULL REFERENCES documents(id), contentHash TEXT NOT NULL, snapshotRef TEXT NOT NULL, observedAt TEXT NOT NULL);
        CREATE TABLE state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        PRAGMA user_version = 1;
      `),
        );
      // Check the existing base before upgrading; malformed v1 data must not be stamped v2.
      this.db.prepare('SELECT id, rootPath, createdAt, lastOpenedAt FROM workspaces LIMIT 1').get();
      this.db.prepare('SELECT id, workspaceId, relativePath, currentHash FROM documents LIMIT 1').get();
      this.db.prepare('SELECT id, documentId, contentHash, snapshotRef, observedAt FROM revisions LIMIT 1').get();
      this.db.prepare('SELECT key, value FROM state LIMIT 1').get();
      if (version < 2)
        this.transaction(() =>
          this.db.exec(`
        CREATE TABLE changes (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), observedAt TEXT NOT NULL, sources TEXT NOT NULL);
        CREATE TABLE changelog_entries (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), status TEXT NOT NULL CHECK(status IN ('proposed','accepted','rejected')), origin TEXT NOT NULL CHECK(origin IN ('manual','llm')), text TEXT NOT NULL, entryCreatedAt TEXT NOT NULL, acceptedAt TEXT, metadata TEXT NOT NULL);
        CREATE TABLE changelog_evidence (entryId TEXT NOT NULL REFERENCES changelog_entries(id), changeId TEXT NOT NULL REFERENCES changes(id), PRIMARY KEY(entryId, changeId));
        PRAGMA user_version = 2;
      `),
        );
      if (version < 3)
        this.transaction(() =>
          this.db.exec(`
        CREATE TABLE instruction_versions (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), documentId TEXT NOT NULL REFERENCES documents(id), revisionId TEXT NOT NULL REFERENCES revisions(id), label TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('major','patch')), target TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('experiment','active','archived','rejected')), parentId TEXT REFERENCES instruction_versions(id), relation TEXT NOT NULL CHECK(relation IN ('succeeds','distilled')), parentBasis TEXT NOT NULL CHECK(parentBasis IN ('suggested','confirmed')), note TEXT NOT NULL, createdAt TEXT NOT NULL, deployedAt TEXT, UNIQUE(workspaceId, target, label));
        CREATE UNIQUE INDEX one_active_version ON instruction_versions(workspaceId, target) WHERE status='active';
        PRAGMA user_version = 3;
      `),
        );
      // Drafts live here too: a power cut or a cleared browser store then costs a second of typing, not the draft.
      if (version < 4)
        this.transaction(() =>
          this.db.exec(`
        ALTER TABLE documents ADD COLUMN kind TEXT;
        ALTER TABLE documents ADD COLUMN kindBasis TEXT NOT NULL DEFAULT 'guessed';
        ALTER TABLE instruction_versions ADD COLUMN coreId TEXT REFERENCES instruction_versions(id);
        CREATE TABLE drafts (documentId TEXT PRIMARY KEY REFERENCES documents(id), content TEXT NOT NULL, expectedHash TEXT NOT NULL, updatedAt TEXT NOT NULL);
        CREATE TABLE recovery (id TEXT PRIMARY KEY, documentId TEXT NOT NULL REFERENCES documents(id), content TEXT NOT NULL, createdAt TEXT NOT NULL);
        CREATE INDEX recovery_by_document ON recovery(documentId, createdAt);
        PRAGMA user_version = 4;
      `),
        );
      // Behaviour tests keep the frozen run and every call the app made, so a changelog can point at what was observed.
      if (version < 5)
        this.transaction(() =>
          this.db.exec(`
        CREATE TABLE behavior_runs (id TEXT PRIMARY KEY, workspaceId TEXT NOT NULL REFERENCES workspaces(id), leftHash TEXT NOT NULL, rightHash TEXT NOT NULL, data TEXT NOT NULL, createdAt TEXT NOT NULL);
        CREATE INDEX behavior_by_pair ON behavior_runs(workspaceId, rightHash, leftHash);
        CREATE TABLE behavior_calls (runId TEXT NOT NULL REFERENCES behavior_runs(id), test INTEGER NOT NULL, side TEXT NOT NULL CHECK(side IN ('a','b')), attempt INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(runId, test, side, attempt));
        PRAGMA user_version = 5;
      `),
        );
      this.db.prepare('SELECT id FROM revisions LIMIT 1').get();
      fs.mkdirSync(this.snapshots, { recursive: true });
    } catch (error) {
      this.db.close();
      throw error;
    }
  }
  close() {
    this.db.close();
  }
  transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  list() {
    return this.db.prepare('SELECT * FROM workspaces ORDER BY lastOpenedAt DESC').all() as unknown as Workspace[];
  }
  active() {
    return (this.db.prepare("SELECT value FROM state WHERE key='activeWorkspace'").get() as any)?.value as
      string | undefined;
  }
  workspace(id: string) {
    const value = this.db.prepare('SELECT * FROM workspaces WHERE id=?').get(id) as unknown as Workspace;
    if (!value) throw new WorkspaceError('Workspace không tồn tại.', 404);
    return value;
  }
  /** Several folders can be on screen at once; only the one being worked in is active. */
  register(rootPath: string, activate = true) {
    if (typeof rootPath !== 'string' || !path.isAbsolute(rootPath))
      throw new WorkspaceError('Cần đường dẫn thư mục tuyệt đối.');
    const root = fs.realpathSync(rootPath);
    if (!fs.statSync(root).isDirectory()) throw new WorkspaceError('Workspace phải là thư mục.');
    if (this.within(this.directory, root)) throw new WorkspaceError('Không chọn thư mục metadata làm workspace.');
    const now = new Date().toISOString();
    this.db
      .prepare(
        'INSERT INTO workspaces VALUES (?, ?, ?, ?) ON CONFLICT(rootPath) DO UPDATE SET lastOpenedAt=excluded.lastOpenedAt',
      )
      .run(randomUUID(), root, now, now);
    const workspace = this.list().find(w => w.rootPath === root)!;
    if (activate) this.activate(workspace.id);
    return workspace;
  }
  activate(id: string) {
    const workspace = this.workspace(id);
    this.transaction(() => {
      this.db.prepare('UPDATE workspaces SET lastOpenedAt=? WHERE id=?').run(new Date().toISOString(), id);
      this.db
        .prepare("INSERT INTO state VALUES ('activeWorkspace', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(id);
    });
    return workspace;
  }
  private within(root: string, target: string) {
    const rel = path.relative(path.resolve(root), path.resolve(target));
    return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
  }
  private file(workspaceId: string, relativePath: string) {
    const root = this.workspace(workspaceId).rootPath;
    if (!relativePath || path.isAbsolute(relativePath) || relativePath.includes(':'))
      throw new WorkspaceError('Đường dẫn không hợp lệ.');
    const target = path.resolve(root, relativePath);
    if (!this.within(root, target) || this.within(this.directory, target))
      throw new WorkspaceError('Đường dẫn nằm ngoài workspace hoặc thuộc metadata.');
    // Reject symlinks/junctions, including intermediate directories; do not follow them on save.
    let current = root;
    if (fs.realpathSync(root) !== root) throw new WorkspaceError('Workspace root đã bị thay thế.');
    for (const segment of path.relative(root, target).split(path.sep)) {
      current = path.join(current, segment);
      if (fs.lstatSync(current).isSymbolicLink()) throw new WorkspaceError('Không mở symlink/junction.');
    }
    if (!fs.statSync(target).isFile()) throw new WorkspaceError('Đường dẫn không phải file.');
    return target;
  }
  document(id: string) {
    const doc = this.db.prepare('SELECT * FROM documents WHERE id=?').get(id) as unknown as WorkspaceDocument;
    if (!doc) throw new WorkspaceError('Tài liệu không tồn tại.', 404);
    return doc;
  }
  private snapshot(bytes: Buffer) {
    const digest = hash(bytes),
      target = path.join(this.snapshots, digest);
    const intact = () => hash(fs.readFileSync(target)) === digest;
    try {
      if (intact()) return digest;
    } catch (error: any) {
      if (error.code !== 'ENOENT') throw error;
    }
    // Write aside, flush, then rename: a crash can never leave a partial file under the content hash.
    // A damaged snapshot is replaced only here, where these bytes are proven to match its name.
    const temporary = path.join(this.snapshots, `.${digest}.${randomUUID()}.tmp`);
    try {
      const fd = fs.openSync(temporary, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, bytes);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      if (fs.existsSync(target)) fs.chmodSync(target, 0o600); // Windows refuses to rename over a read-only file.
      fs.renameSync(temporary, target);
      fs.chmodSync(target, 0o400);
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
    if (!intact()) throw new Error('Snapshot hỏng; từ chối ghi nhận revision.');
    return digest;
  }
  private observe(workspaceId: string, relativePath: string, bytes: Buffer) {
    const digest = this.snapshot(bytes);
    const stat = fs.statSync(this.file(workspaceId, relativePath), { bigint: true });
    const fileKey = stat.ino ? `${stat.dev}:${stat.ino}` : '';
    return this.transaction(() => {
      let doc = this.db
        .prepare('SELECT * FROM documents WHERE workspaceId=? AND relativePath=?')
        .get(workspaceId, relativePath) as unknown as WorkspaceDocument;
      if (!doc && fileKey) {
        // Bounded rename heuristic: unique same filesystem identity + bytes, old path absent.
        const candidates = this.db
          .prepare('SELECT * FROM documents WHERE workspaceId=? AND fileKey=? AND currentHash=?')
          .all(workspaceId, fileKey, digest) as unknown as WorkspaceDocument[];
        if (
          candidates.length === 1 &&
          !fs.existsSync(path.join(this.workspace(workspaceId).rootPath, candidates[0].relativePath))
        ) {
          doc = { ...candidates[0], relativePath, type: types[path.extname(relativePath).toLowerCase()] };
          this.db.prepare('UPDATE documents SET relativePath=?, type=? WHERE id=?').run(relativePath, doc.type, doc.id);
        }
      }
      if (!doc) {
        doc = {
          id: randomUUID(),
          workspaceId,
          relativePath,
          type: types[path.extname(relativePath).toLowerCase()],
          currentHash: '',
          missing: 0,
          kind: null,
          kindBasis: 'guessed',
        };
        this.db
          .prepare(
            'INSERT INTO documents (id, workspaceId, relativePath, type, currentHash, missing) VALUES (?, ?, ?, ?, ?, 0)',
          )
          .run(doc.id, workspaceId, relativePath, doc.type, '');
      }
      if (doc.currentHash !== digest) {
        this.db
          .prepare('INSERT INTO revisions VALUES (?, ?, ?, ?, ?)')
          .run(randomUUID(), doc.id, digest, digest, new Date().toISOString());
      }
      let { kind } = doc;
      if (doc.kindBasis === 'guessed') {
        try {
          kind = guessKind(relativePath, decode(bytes).content);
        } catch {
          kind = guessKind(relativePath);
        }
      }
      this.db
        .prepare('UPDATE documents SET currentHash=?, missing=0, fileKey=?, kind=? WHERE id=?')
        .run(digest, fileKey, kind, doc.id);
      return { ...doc, currentHash: digest, missing: 0, kind };
    });
  }
  scan(id: string, activate = true) {
    const workspace = activate ? this.activate(id) : this.workspace(id),
      seen = new Set<string>(),
      errors: string[] = [];
    const structures = new Map<string, WorkspaceDocument['structure']>();
    const metadata = path.resolve(this.directory);
    const walk = (directory: string) => {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(directory, { withFileTypes: true });
      } catch (error: any) {
        errors.push(`${directory}: ${error.message}`);
        return;
      }
      for (const entry of entries) {
        const full = path.join(directory, entry.name);
        if (entry.isSymbolicLink() || this.within(metadata, full) || ['.git', 'node_modules'].includes(entry.name))
          continue;
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.isFile() || !types[path.extname(entry.name).toLowerCase()]) continue;
        const relative = path.relative(workspace.rootPath, full);
        seen.add(relative);
        try {
          const bytes = fs.readFileSync(this.file(id, relative));
          this.observe(id, relative, bytes);
          try {
            structures.set(relative, parseSource(decode(bytes).content, types[path.extname(relative).toLowerCase()]));
          } catch (error: any) {
            structures.set(relative, { entries: [], error: error.message });
          }
        } catch (error: any) {
          errors.push(`${relative}: ${error.message}`);
        }
      }
    };
    walk(workspace.rootPath);
    // Incomplete scans must not mark unreadable subtrees as deleted.
    if (!errors.length)
      this.transaction(() => {
        for (const doc of this.documents(id))
          if (!seen.has(doc.relativePath)) this.db.prepare('UPDATE documents SET missing=1 WHERE id=?').run(doc.id);
      });
    return {
      documents: this.documents(id).map(doc => ({ ...doc, structure: structures.get(doc.relativePath) })),
      errors,
    };
  }
  documents(id: string) {
    return this.db
      .prepare('SELECT * FROM documents WHERE workspaceId=? ORDER BY relativePath')
      .all(id) as unknown as WorkspaceDocument[];
  }
  revisions(id: string) {
    this.document(id);
    return this.db
      .prepare('SELECT * FROM revisions WHERE documentId=? ORDER BY rowid')
      .all(id) as unknown as Revision[];
  }
  open(id: string): OpenDocument {
    const previous = this.document(id);
    const bytes = fs.readFileSync(this.file(previous.workspaceId, previous.relativePath));
    const decoded = decode(bytes);
    const document = this.observe(previous.workspaceId, previous.relativePath, bytes);
    return {
      document,
      ...decoded,
      hash: hash(bytes),
      parsed: parseSource(decoded.content, document.type),
      revisions: this.revisions(id),
      stats: fileStats(bytes),
    };
  }
  save(id: string, content: string, expectedHash: string) {
    if (typeof content !== 'string' || typeof expectedHash !== 'string')
      throw new WorkspaceError('Thiếu nội dung hoặc hash gốc.');
    const doc = this.document(id),
      target = this.file(doc.workspaceId, doc.relativePath);
    const before = fs.readFileSync(target),
      format = decode(before);
    if (hash(before) !== expectedHash) {
      this.observe(doc.workspaceId, doc.relativePath, before);
      throw new WorkspaceError(
        'File đã thay đổi bên ngoài. Draft được giữ; hãy mở lại file để đối chiếu trước khi lưu.',
        409,
      );
    }
    const normalized = content.replace(/\r\n/g, '\n');
    if (normalized === format.content.replace(/\r\n/g, '\n')) return this.open(id);
    if (format.lineEnding === 'mixed')
      throw new WorkspaceError('File có line ending hỗn hợp; từ chối chuyển đổi âm thầm. Draft được giữ.');
    const next = Buffer.from(
      (format.bom ? '\uFEFF' : '') + (format.lineEnding === 'CRLF' ? normalized.replace(/\n/g, '\r\n') : normalized),
      'utf8',
    );
    this.observe(doc.workspaceId, doc.relativePath, before);
    this.snapshot(next); // Fail before writing the user's file if history storage is unavailable.
    const temporary = path.join(path.dirname(target), `.${path.basename(target)}.${randomUUID()}.tmp`);
    let wrote = false;
    try {
      const fd = fs.openSync(temporary, 'wx', fs.statSync(target).mode);
      try {
        fs.writeFileSync(fd, next);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      this.file(doc.workspaceId, doc.relativePath);
      if (hash(fs.readFileSync(target)) !== expectedHash)
        throw new WorkspaceError('File thay đổi trong khi lưu; draft được giữ.', 409);
      fs.renameSync(temporary, target);
      wrote = true;
      this.observe(doc.workspaceId, doc.relativePath, next);
      return this.open(id);
    } catch (error) {
      if (wrote)
        throw new WorkspaceError(
          'File đã ghi nhưng metadata chưa được xác nhận. Draft được giữ; scan/mở lại để phục hồi revision.',
          500,
        );
      throw error;
    } finally {
      if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    }
  }
  /** null hands the choice back to the guess. The file itself is never marked. */
  setKind(id: string, kind: DocumentKind | null) {
    if (kind !== null && !isKind(kind)) throw new WorkspaceError('Loại file không hợp lệ.');
    this.document(id);
    this.db.prepare('UPDATE documents SET kind=?, kindBasis=? WHERE id=?').run(kind, kind ? 'set' : 'guessed', id);
    if (!kind) this.open(id);
    return this.document(id);
  }
  /** Creates an empty or given text file. It never replaces a file and never creates folders outside the root. */
  create(workspaceId: string, relativePath: string, content = '', kind?: DocumentKind) {
    const root = this.workspace(workspaceId).rootPath;
    if (typeof relativePath !== 'string' || typeof content !== 'string')
      throw new WorkspaceError('Tên file không hợp lệ.');
    const parts = relativePath.trim().split(/[\\/]/),
      name = parts.at(-1)!;
    // Windows names: no reserved characters or devices, no trailing dot or space.
    if (
      parts.some(
        p =>
          !p ||
          /[<>:"|?*\u0000-\u001f]/.test(p) ||
          /[. ]$/.test(p) ||
          /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p) ||
          ['.git', 'node_modules'].includes(p.toLowerCase()),
      )
    )
      throw new WorkspaceError('Tên file không hợp lệ.');
    if (!types[path.extname(name).toLowerCase()])
      throw new WorkspaceError('Tên file cần đuôi .md, .txt, .mdc, .yaml hoặc .yml.');
    if (kind !== undefined && !isKind(kind)) throw new WorkspaceError('Loại file không hợp lệ.');
    if (fs.realpathSync(root) !== root) throw new WorkspaceError('Workspace root đã bị thay thế.');
    let folder = root;
    for (const part of parts.slice(0, -1)) {
      folder = path.join(folder, part);
      if (!fs.existsSync(folder)) {
        if (this.within(this.directory, folder)) break;
        fs.mkdirSync(folder);
      }
      const stat = fs.lstatSync(folder);
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new WorkspaceError('Không mở symlink/junction.');
    }
    const target = path.join(folder, name),
      relative = path.relative(root, target);
    if (this.within(this.directory, target))
      throw new WorkspaceError('Đường dẫn nằm ngoài workspace hoặc thuộc metadata.');
    try {
      const fd = fs.openSync(target, 'wx');
      try {
        fs.writeFileSync(fd, content.replace(/\r\n/g, '\n'));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
    } catch (error: any) {
      if (error.code === 'EEXIST') throw new WorkspaceError('Đã có file cùng tên; không ghi đè.', 409);
      throw error;
    }
    const document = this.observe(workspaceId, relative, fs.readFileSync(target));
    return kind && kind !== document.kind ? this.setKind(document.id, kind) : document;
  }
  drafts(workspaceId: string) {
    return this.db
      .prepare(
        'SELECT d.* FROM drafts d JOIN documents o ON o.id=d.documentId WHERE o.workspaceId=? ORDER BY d.updatedAt DESC',
      )
      .all(workspaceId) as unknown as Draft[];
  }
  draft(id: string) {
    return this.db.prepare('SELECT * FROM drafts WHERE documentId=?').get(id) as unknown as Draft | undefined;
  }
  private keepCopy(id: string, content: string, now: number) {
    const last = this.db
      .prepare('SELECT content FROM recovery WHERE documentId=? ORDER BY createdAt DESC, rowid DESC LIMIT 1')
      .get(id) as { content: string } | undefined;
    if (last?.content !== content)
      this.db
        .prepare('INSERT INTO recovery VALUES (?, ?, ?, ?)')
        .run(randomUUID(), id, content, new Date(now).toISOString());
  }
  /** Stores the unsaved text, plus a recovery copy at most every five minutes. The file on disk is not touched. */
  saveDraft(id: string, content: string, expectedHash: string, now = Date.now()) {
    if (typeof content !== 'string' || typeof expectedHash !== 'string')
      throw new WorkspaceError('Thiếu nội dung hoặc hash gốc.');
    this.document(id);
    this.transaction(() => {
      this.db
        .prepare(
          'INSERT INTO drafts VALUES (?, ?, ?, ?) ON CONFLICT(documentId) DO UPDATE SET content=excluded.content, expectedHash=excluded.expectedHash, updatedAt=excluded.updatedAt',
        )
        .run(id, content, expectedHash, new Date(now).toISOString());
      const last = this.db.prepare('SELECT MAX(createdAt) AS at FROM recovery WHERE documentId=?').get(id) as {
        at: string | null;
      };
      if (!last.at || now - Date.parse(last.at) >= COPY_EVERY) this.keepCopy(id, content, now);
      this.db.prepare('DELETE FROM recovery WHERE createdAt<?').run(new Date(now - COPY_KEPT).toISOString());
    });
    return this.draft(id)!;
  }
  /** Preserve the replaced draft even when the periodic recovery copy is not due yet. */
  restoreDraft(id: string, recoveryId: string, previous: Pick<Draft, 'content' | 'expectedHash'>, now = Date.now()) {
    this.document(id);
    if (typeof previous?.content !== 'string' || typeof previous.expectedHash !== 'string')
      throw new WorkspaceError('Thiếu nội dung hoặc hash gốc.');
    return this.transaction(() => {
      const copy = this.recovery(id).find(c => c.id === recoveryId);
      if (!copy) throw new WorkspaceError('Không tìm thấy bản khôi phục.', 404);
      const current = this.draft(id);
      if (current && (current.content !== previous.content || current.expectedHash !== previous.expectedHash))
        throw new WorkspaceError('Bản nháp đã thay đổi; hãy mở lại trước khi khôi phục.', 409);
      // Restoring is a destructive draft replacement, so it bypasses the five-minute interval.
      // Keeping the replaced text and writing the restored draft must succeed or fail together.
      this.keepCopy(id, previous.content, now);
      this.db
        .prepare(
          'INSERT INTO drafts VALUES (?, ?, ?, ?) ON CONFLICT(documentId) DO UPDATE SET content=excluded.content, expectedHash=excluded.expectedHash, updatedAt=excluded.updatedAt',
        )
        .run(id, copy.content, previous.expectedHash, new Date(now).toISOString());
      return this.draft(id)!;
    });
  }
  /** Saved or discarded: the draft goes, its last text stays among the recovery copies. */
  dropDraft(id: string, now = Date.now()) {
    const draft = this.draft(id);
    if (draft)
      this.transaction(() => {
        this.keepCopy(id, draft.content, now);
        this.db.prepare('DELETE FROM drafts WHERE documentId=?').run(id);
      });
    return this.recovery(id);
  }
  recovery(id: string) {
    this.document(id);
    return this.db
      .prepare('SELECT * FROM recovery WHERE documentId=? ORDER BY createdAt DESC, rowid DESC')
      .all(id) as unknown as RecoveryCopy[];
  }
  revision(id: string) {
    const revision = this.db.prepare('SELECT * FROM revisions WHERE id=?').get(id) as unknown as Revision;
    if (!revision) throw new WorkspaceError('Revision không tồn tại.', 404);
    if (!/^[a-f0-9]{64}$/.test(revision.snapshotRef)) throw new Error('Snapshot reference không hợp lệ.');
    const bytes = fs.readFileSync(path.join(this.snapshots, revision.snapshotRef));
    if (hash(bytes) !== revision.contentHash) throw new Error('Snapshot hỏng.');
    return { revision, ...decode(bytes), stats: fileStats(bytes) };
  }
  diff(oldId: string, newId: string) {
    return this.compare({ kind: 'revision', revisionId: oldId }, { kind: 'revision', revisionId: newId });
  }
  comparisonSource(source: ComparisonSource) {
    if (!source || typeof source !== 'object') throw new WorkspaceError('Nguồn so sánh không hợp lệ.');
    if (source.kind === 'text') {
      if (typeof source.text !== 'string' || !source.text.trim())
        throw new WorkspaceError('Văn bản dán vào đang trống.');
      const provenance: ComparisonProvenance = {
        kind: 'text',
        documentId: '',
        contentHash: hash(Buffer.from(source.text)),
        relativePath: '',
        type: 'markdown',
      };
      return { content: source.text, provenance };
    }
    let content: string, document: WorkspaceDocument, contentHash: string, revisionId: string | undefined;
    if (source.kind === 'current' && typeof source.documentId === 'string' && source.documentId) {
      const opened = this.open(source.documentId);
      ({ content, document } = opened);
      contentHash = opened.hash;
    } else if (source.kind === 'revision' && typeof source.revisionId === 'string' && source.revisionId) {
      const snapshot = this.revision(source.revisionId);
      content = snapshot.content;
      document = this.document(snapshot.revision.documentId);
      contentHash = snapshot.revision.contentHash;
      revisionId = snapshot.revision.id;
    } else throw new WorkspaceError('Nguồn so sánh không hợp lệ.');
    const provenance: ComparisonProvenance = {
      kind: source.kind,
      documentId: document.id,
      contentHash,
      relativePath: document.relativePath,
      type: document.type,
      ...(revisionId ? { revisionId } : {}),
    };
    return { content, provenance };
  }
  compare(left: ComparisonSource, right: ComparisonSource): DocumentComparison {
    const old = this.comparisonSource(left);
    // Resolve identical sources once so CURRENT vs itself always compares the same read.
    const same =
      left.kind === 'current' && right?.kind === 'current'
        ? left.documentId === right.documentId
        : left.kind === 'revision' && right?.kind === 'revision' && left.revisionId === right.revisionId;
    const next = same ? old : this.comparisonSource(right);
    return {
      ...documentDiff(old.content, next.content, old.provenance.revisionId, next.provenance.revisionId),
      left: old.provenance,
      right: next.provenance,
      oldStructure: parseSource(old.content, old.provenance.type),
      newStructure: parseSource(next.content, next.provenance.type),
    };
  }
  search(id: string, query: string) {
    const scan = this.scan(id),
      hits: SearchHit[] = [];
    if (!query.trim()) return { hits, errors: scan.errors };
    const needle = query.toLocaleLowerCase();
    for (const doc of scan.documents.filter(d => !d.missing)) {
      try {
        const opened = this.open(doc.id),
          lines = opened.content.split(/\r?\n/),
          matched = new Set<number>();
        if (doc.relativePath.toLocaleLowerCase().includes(needle)) matched.add(1);
        lines.forEach((line, i) => {
          if (line.toLocaleLowerCase().includes(needle)) matched.add(i + 1);
        });
        opened.parsed.entries.forEach(entry => {
          if (`${entry.path} ${entry.title}`.toLocaleLowerCase().includes(needle)) matched.add(entry.line);
        });
        for (const line of [...matched].sort((a, b) => a - b))
          hits.push({ document: doc, line, preview: (lines[line - 1] || doc.relativePath).slice(0, 240) });
      } catch (error: any) {
        scan.errors.push(`${doc.relativePath}: ${error.message}`);
      }
    }
    return { hits, errors: scan.errors };
  }
}
