import { randomUUID } from 'node:crypto';
import { WorkspaceError, WorkspaceStore } from './workspace';
import { BehaviorStore } from './behavior';
import { InstallationStore } from './installations';
import { behaviorMatches } from '../src/agent-tests';
import { deploymentTargets, joinTarget, PROMPT_TARGET, splitTarget } from '../src/instruction-platforms';
import { suggestParent } from '../src/version-lineage';
import type { RecordedChange, RuntimeVerification } from '../src/changelog-types';
import type { CoreReport, InstructionVersion, RegisterVersionsRequest, VersionName } from '../src/version-types';

type Row = Omit<InstructionVersion, 'relativePath' | 'contentHash' | 'file' | 'stats' | 'runtime'>;
const statuses = ['experiment', 'active', 'archived', 'rejected'],
  kinds = ['major', 'patch'],
  relations = ['succeeds', 'distilled'];
function choice(value: unknown, allowed: string[], name: string) {
  if (typeof value !== 'string' || !allowed.includes(value)) throw new WorkspaceError(`${name} không hợp lệ.`);
  return value;
}
function label(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100 || /[\r\n]/.test(value))
    throw new WorkspaceError('Tên phiên bản cần 1–100 ký tự trên một dòng.');
  return value.trim();
}
function target(value: unknown) {
  const { id, line } = splitTarget(typeof value === 'string' ? value : '');
  choice(id, [...deploymentTargets.map(t => t.id), PROMPT_TARGET], 'Hồ sơ triển khai');
  if (line.length > 60 || /[#\r\n]/.test(line))
    throw new WorkspaceError('Tên dòng phiên bản cần tối đa 60 ký tự, không có dấu #.');
  if (id === PROMPT_TARGET && !line.trim())
    throw new WorkspaceError('Prompt cần một tên để các phiên bản của nó đi cùng nhau.');
  return joinTarget(id, line);
}
/**
 * Rules as sentences, since many instructions pack a whole section into one line. Bullets, numbering, emphasis and spacing do not count;
 * headings name a part rather than ask for anything, so they are left out. A short sentence is a rule like any other: a two-word prohibition forbids as much as a long one.
 */
export const coreSentences = (text: string) => [
  ...new Set(
    text
      .split(/\r?\n/)
      .filter(line => !/^\s{0,3}#{1,6}\s/.test(line))
      .flatMap(line => line.split(/(?<=[.;!?])\s+/))
      .map(line =>
        line
          .normalize('NFC')
          .replace(/^\s*(?:[-*+>]+|\d+[.)])\s*/, '')
          .replace(/[*_`]/g, '')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter(line => /[\p{L}\p{N}]/u.test(line)),
  ),
];

/** A version is a name on an immutable snapshot. New content needs a new version. */
export class VersionStore {
  constructor(readonly store: WorkspaceStore) {}
  private rows(workspaceId: string) {
    this.store.workspace(workspaceId);
    return this.store.db
      .prepare('SELECT * FROM instruction_versions WHERE workspaceId=? ORDER BY rowid')
      .all(workspaceId) as unknown as Row[];
  }
  private row(workspaceId: string, id: string) {
    const row = this.rows(workspaceId).find(v => v.id === id);
    if (!row) throw new WorkspaceError('Phiên bản không tồn tại trong workspace.', 404);
    return row;
  }
  private any(id: unknown) {
    const row =
      typeof id === 'string'
        ? (this.store.db.prepare('SELECT * FROM instruction_versions WHERE id=?').get(id) as unknown as Row)
        : undefined;
    if (!row) throw new WorkspaceError('Phiên bản không tồn tại trong workspace.', 404);
    return row;
  }
  private name(row: Row): VersionName {
    const { id, label, target, revisionId, workspaceId } = row;
    return {
      id,
      label,
      target,
      revisionId,
      workspaceId,
      relativePath: this.store.document(row.documentId).relativePath,
    };
  }
  /** Every version in every registered folder: a core usually lives outside the project that borrowed it. */
  names(): VersionName[] {
    return (this.store.db.prepare('SELECT * FROM instruction_versions ORDER BY rowid').all() as unknown as Row[]).map(
      row => this.name(row),
    );
  }
  core(workspaceId: string, id: string): CoreReport {
    const row = this.row(workspaceId, id);
    if (!row.coreId) throw new WorkspaceError('Phiên bản này chưa ghi core lấy từ đâu.');
    const core = this.any(row.coreId),
      text = (v: Row) => coreSentences(this.store.revision(v.revisionId).content);
    const line = this.rows(core.workspaceId).filter(v => v.target === core.target);
    // The version in use decides. Without one, follow the main line to its end; experiments that were rejected do not count.
    let latest = line.find(v => v.status === 'active');
    if (!latest) {
      latest = core;
      for (const seen = new Set<string>(); latest && !seen.has(latest.id);) {
        seen.add(latest.id);
        const next = line
          .filter(
            v =>
              v.parentId === latest!.id &&
              v.relation === 'succeeds' &&
              v.status !== 'rejected' &&
              v.status !== 'experiment',
          )
          .at(-1);
        if (next) latest = next;
      }
    }
    const own = new Set(text(row)),
      borrowed = text(core),
      known = new Set(borrowed),
      missing = borrowed.filter(l => !own.has(l));
    return {
      core: this.name(core),
      ...(latest.id !== core.id ? { latest: this.name(latest) } : {}),
      total: borrowed.length,
      kept: borrowed.length - missing.length,
      missing,
      pending: latest.id === core.id ? [] : text(latest).filter(l => !known.has(l) && !own.has(l)),
    };
  }
  list(workspaceId: string): InstructionVersion[] {
    // Behavior evidence belongs to accepted changelog entries; it is read from there, not copied.
    const evidence = this.store.db
      .prepare(
        `SELECT e.metadata, c.sources FROM changelog_entries e JOIN changelog_evidence x ON x.entryId=e.id
      JOIN changes c ON c.id=x.changeId WHERE e.workspaceId=? AND e.status='accepted'`,
      )
      .all(workspaceId)
      .map((r: any) => ({
        sources: JSON.parse(r.sources) as Pick<RecordedChange, 'left' | 'right'>,
        runtime: JSON.parse(r.metadata).runtime as RuntimeVerification | undefined,
      }))
      .filter(e => {
        if (!e.runtime || e.runtime.status === 'not-run') return false;
        if (!e.runtime.runId) return true; // Existing manually recorded evidence keeps its meaning.
        try {
          return behaviorMatches(new BehaviorStore(this.store).run(e.runtime.runId), { workspaceId, ...e.sources });
        } catch {
          return false;
        }
      });
    return this.rows(workspaceId).map(row => {
      const document = this.store.document(row.documentId);
      const revision = this.store.revisions(row.documentId).find(r => r.id === row.revisionId)!;
      let stats: InstructionVersion['stats'];
      try {
        stats = this.store.revision(row.revisionId).stats;
      } catch {
        /* Shown as unavailable; other versions stay usable. */
      }
      return {
        ...row,
        relativePath: document.relativePath,
        contentHash: revision.contentHash,
        file: document.missing ? 'missing' : document.currentHash === revision.contentHash ? 'same' : 'changed',
        ...(stats ? { stats } : {}),
        runtime: evidence
          .filter(
            e => e.sources.right.documentId === row.documentId && e.sources.right.contentHash === revision.contentHash,
          )
          .map(e => e.runtime!),
      };
    });
  }
  private unique(rows: Row[], name: string, targetId: string, except?: string) {
    if (rows.some(v => v.id !== except && v.label === name && v.target === targetId))
      throw new WorkspaceError(`Phiên bản ${name} đã có trong hồ sơ này.`, 409);
  }
  private activate(workspaceId: string, targetId: string) {
    this.store.db
      .prepare("UPDATE instruction_versions SET status='archived' WHERE workspaceId=? AND target=? AND status='active'")
      .run(workspaceId, targetId);
  }
  register(request: RegisterVersionsRequest) {
    const existing = this.rows(request?.workspaceId),
      targetId = target(request.target),
      status = choice(request.status, statuses, 'Trạng thái');
    if (!Array.isArray(request.items) || !request.items.length || request.items.length > 500)
      throw new WorkspaceError('Cần 1–500 tài liệu.');
    if (status === 'active' && request.items.length > 1)
      throw new WorkspaceError('Mỗi hồ sơ chỉ có một bản hiện hành; hãy đặt riêng sau khi ghi.');
    // Reading files may record revisions in its own transaction, so resolve every source first.
    const added = request.items.map(item => {
      const name = label(item?.label),
        kind = choice(item.kind, kinds, 'Loại phiên bản');
      const opened = this.store.open(item.documentId);
      if (opened.document.workspaceId !== request.workspaceId)
        throw new WorkspaceError('Tài liệu không thuộc workspace.');
      if (opened.hash !== item.expectedHash)
        throw new WorkspaceError(`${opened.document.relativePath} đã thay đổi; hãy quét lại rồi ghi phiên bản.`, 409);
      return {
        id: randomUUID(),
        workspaceId: request.workspaceId,
        documentId: item.documentId,
        revisionId: opened.revisions.filter(r => r.contentHash === opened.hash).at(-1)!.id,
        label: name,
        kind,
        target: targetId,
        status,
        parentId: null as string | null,
        coreId: null,
        relation: 'succeeds',
        parentBasis: 'confirmed',
        note: '',
        createdAt: new Date().toISOString(),
        deployedAt: null,
      } as Row;
    });
    added.forEach((v, i) => this.unique([...existing, ...added.slice(0, i)], v.label, targetId));
    if (request.suggestParents)
      for (const v of added) {
        const parent = suggestParent(
          v.label,
          [...existing, ...added].filter(p => p.target === targetId && p.id !== v.id),
        );
        if (parent) {
          v.parentId = parent.id;
          v.parentBasis = 'suggested';
        }
      }
    this.store.transaction(() => {
      if (status === 'active') this.activate(request.workspaceId, targetId);
      // Parents may follow their children in the batch, so link after every row exists.
      const insert = this.store.db.prepare(
        'INSERT INTO instruction_versions (id, workspaceId, documentId, revisionId, label, kind, target, status, parentId, relation, parentBasis, note, createdAt, deployedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)',
      );
      for (const v of added)
        insert.run(
          v.id,
          v.workspaceId,
          v.documentId,
          v.revisionId,
          v.label,
          v.kind,
          v.target,
          v.status,
          v.relation,
          v.parentBasis,
          v.note,
          v.createdAt,
        );
      for (const v of added)
        if (v.parentId)
          this.store.db.prepare('UPDATE instruction_versions SET parentId=? WHERE id=?').run(v.parentId, v.id);
    });
    return this.list(request.workspaceId);
  }
  patch(workspaceId: string, id: string, body: any) {
    if (
      !body ||
      typeof body !== 'object' ||
      Object.keys(body).some(
        k =>
          !['workspaceId', 'label', 'kind', 'target', 'status', 'parentId', 'relation', 'coreId', 'note'].includes(k),
      )
    )
      throw new WorkspaceError('Trường chỉnh sửa không hợp lệ.');
    this.store.transaction(() => {
      const rows = this.rows(workspaceId),
        next = { ...this.row(workspaceId, id) };
      if (body.label !== undefined) next.label = label(body.label);
      if (body.kind !== undefined) next.kind = choice(body.kind, kinds, 'Loại phiên bản') as Row['kind'];
      if (body.target !== undefined) next.target = target(body.target);
      if (body.status !== undefined) next.status = choice(body.status, statuses, 'Trạng thái') as Row['status'];
      if (body.relation !== undefined) next.relation = choice(body.relation, relations, 'Quan hệ') as Row['relation'];
      if (body.note !== undefined) {
        if (typeof body.note !== 'string' || body.note.length > 4000)
          throw new WorkspaceError('Ghi chú tối đa 4000 ký tự.');
        next.note = body.note;
      }
      if (body.parentId !== undefined) {
        if (body.parentId !== null) {
          // Following parents upward must never return here.
          const seen = new Set<string>();
          for (
            let cursor: string | null = this.row(workspaceId, body.parentId).id;
            cursor && !seen.has(cursor);
            cursor = rows.find(v => v.id === cursor)!.parentId
          ) {
            if (cursor === id) throw new WorkspaceError('Bản cha tạo thành vòng lặp lineage.');
            seen.add(cursor);
          }
        }
        next.parentId = body.parentId;
        next.parentBasis = 'confirmed';
      }
      if (body.coreId !== undefined) {
        if (body.coreId !== null) {
          const core = this.any(body.coreId);
          if (core.workspaceId === workspaceId && core.target === next.target)
            throw new WorkspaceError('Core phải lấy từ một dòng phiên bản khác; bản trước trong cùng dòng là bản cha.');
        }
        next.coreId = body.coreId;
      }
      this.unique(rows, next.label, next.target, id);
      const current = rows.find(v => v.id === id)!;
      if (next.status === 'active' && (current.status !== 'active' || current.target !== next.target))
        this.activate(workspaceId, next.target);
      this.store.db
        .prepare(
          'UPDATE instruction_versions SET label=?, kind=?, target=?, status=?, parentId=?, relation=?, parentBasis=?, coreId=?, note=? WHERE id=?',
        )
        .run(
          next.label,
          next.kind,
          next.target,
          next.status,
          next.parentId,
          next.relation,
          next.parentBasis,
          next.coreId,
          next.note,
          id,
        );
    });
    return this.list(workspaceId);
  }
  /** The user states that this exact snapshot was pasted; the application cannot see the platform. */
  deployed(workspaceId: string, id: string) {
    this.row(workspaceId, id);
    this.store.db.prepare('UPDATE instruction_versions SET deployedAt=? WHERE id=?').run(new Date().toISOString(), id);
    return this.list(workspaceId);
  }
  remove(workspaceId: string, id: string) {
    this.row(workspaceId, id);
    const installations = new InstallationStore(this.store).list(workspaceId);
    if (
      installations.installations.some(v => v.version.id === id) ||
      installations.traces.some(v => v.installation.version.id === id)
    )
      throw new WorkspaceError(
        'Phiên bản còn liên kết cài đặt hoặc trace; hãy chuyển sang trạng thái lưu trữ để giữ lịch sử đối chiếu.',
        409,
      );
    const children = this.rows(workspaceId).filter(v => v.parentId === id);
    if (children.length)
      throw new WorkspaceError(
        `Còn phiên bản nhận bản này làm cha: ${children.map(v => v.label).join(', ')}. Hãy đổi bản cha trước.`,
        409,
      );
    const borrowers = this.store.db.prepare('SELECT label FROM instruction_versions WHERE coreId=?').all(id) as {
      label: string;
    }[];
    if (borrowers.length)
      throw new WorkspaceError(
        `Còn phiên bản lấy core từ bản này: ${borrowers.map(v => v.label).join(', ')}. Hãy đổi core của chúng trước.`,
        409,
      );
    this.store.db.prepare('DELETE FROM instruction_versions WHERE id=?').run(id);
    return this.list(workspaceId);
  }
}
