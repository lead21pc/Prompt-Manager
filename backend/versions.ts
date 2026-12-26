import { randomUUID } from 'node:crypto';
import { WorkspaceError, WorkspaceStore } from './workspace';
import { deploymentTargets } from '../src/instruction-platforms';
import { suggestParent } from '../src/version-lineage';
import type { RuntimeVerification } from '../src/changelog-types';
import type { InstructionVersion, RegisterVersionsRequest } from '../src/version-types';

type Row = Omit<InstructionVersion, 'relativePath' | 'contentHash' | 'file' | 'stats' | 'runtime'>;
const statuses = ['experiment', 'active', 'archived', 'rejected'], kinds = ['major', 'patch'], relations = ['succeeds', 'distilled'];
function choice(value: unknown, allowed: string[], name: string) { if (typeof value !== 'string' || !allowed.includes(value)) throw new WorkspaceError(`${name} không hợp lệ.`); return value; }
function label(value: unknown) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100 || /[\r\n]/.test(value)) throw new WorkspaceError('Tên phiên bản cần 1–100 ký tự trên một dòng.');
  return value.trim();
}
const target = (value: unknown) => choice(value, deploymentTargets.map(t => t.id), 'Hồ sơ triển khai');

/** A version is a name on an immutable snapshot. New content needs a new version. */
export class VersionStore {
  constructor(readonly store: WorkspaceStore) {}
  private rows(workspaceId: string) {
    this.store.workspace(workspaceId);
    return this.store.db.prepare('SELECT * FROM instruction_versions WHERE workspaceId=? ORDER BY rowid').all(workspaceId) as unknown as Row[];
  }
  private row(workspaceId: string, id: string) {
    const row = this.rows(workspaceId).find(v => v.id === id);
    if (!row) throw new WorkspaceError('Phiên bản không tồn tại trong workspace.', 404);
    return row;
  }
  list(workspaceId: string): InstructionVersion[] {
    // Behavior evidence belongs to accepted changelog entries; it is read from there, not copied.
    const evidence = this.store.db.prepare(`SELECT e.metadata, c.sources FROM changelog_entries e JOIN changelog_evidence x ON x.entryId=e.id
      JOIN changes c ON c.id=x.changeId WHERE e.workspaceId=? AND e.status='accepted'`).all(workspaceId)
      .map((r: any) => ({ hash: JSON.parse(r.sources).right.contentHash as string, runtime: JSON.parse(r.metadata).runtime as RuntimeVerification | undefined }))
      .filter(e => e.runtime && e.runtime.status !== 'not-run');
    return this.rows(workspaceId).map(row => {
      const document = this.store.document(row.documentId);
      const revision = this.store.revisions(row.documentId).find(r => r.id === row.revisionId)!;
      let stats: InstructionVersion['stats'];
      try { stats = this.store.revision(row.revisionId).stats; } catch { /* Shown as unavailable; other versions stay usable. */ }
      return { ...row, relativePath: document.relativePath, contentHash: revision.contentHash,
        file: document.missing ? 'missing' : document.currentHash === revision.contentHash ? 'same' : 'changed',
        ...(stats ? { stats } : {}), runtime: evidence.filter(e => e.hash === revision.contentHash).map(e => e.runtime!) };
    });
  }
  private unique(rows: Row[], name: string, targetId: string, except?: string) {
    if (rows.some(v => v.id !== except && v.label === name && v.target === targetId)) throw new WorkspaceError(`Phiên bản ${name} đã có trong hồ sơ này.`, 409);
  }
  private activate(workspaceId: string, targetId: string) {
    this.store.db.prepare("UPDATE instruction_versions SET status='archived' WHERE workspaceId=? AND target=? AND status='active'").run(workspaceId, targetId);
  }
  register(request: RegisterVersionsRequest) {
    const existing = this.rows(request?.workspaceId), targetId = target(request.target), status = choice(request.status, statuses, 'Trạng thái');
    if (!Array.isArray(request.items) || !request.items.length || request.items.length > 500) throw new WorkspaceError('Cần 1–500 tài liệu.');
    if (status === 'active' && request.items.length > 1) throw new WorkspaceError('Mỗi hồ sơ chỉ có một bản hiện hành; hãy đặt riêng sau khi ghi.');
    // Reading files may record revisions in its own transaction, so resolve every source first.
    const added = request.items.map(item => {
      const name = label(item?.label), kind = choice(item.kind, kinds, 'Loại phiên bản');
      const opened = this.store.open(item.documentId);
      if (opened.document.workspaceId !== request.workspaceId) throw new WorkspaceError('Tài liệu không thuộc workspace.');
      if (opened.hash !== item.expectedHash) throw new WorkspaceError(`${opened.document.relativePath} đã thay đổi; hãy quét lại rồi ghi phiên bản.`, 409);
      return { id: randomUUID(), workspaceId: request.workspaceId, documentId: item.documentId, revisionId: opened.revisions.filter(r => r.contentHash === opened.hash).at(-1)!.id,
        label: name, kind, target: targetId, status, parentId: null as string | null, relation: 'succeeds', parentBasis: 'confirmed', note: '', createdAt: new Date().toISOString(), deployedAt: null } as Row;
    });
    added.forEach((v, i) => this.unique([...existing, ...added.slice(0, i)], v.label, targetId));
    if (request.suggestParents) for (const v of added) {
      const parent = suggestParent(v.label, [...existing, ...added].filter(p => p.target === targetId && p.id !== v.id));
      if (parent) { v.parentId = parent.id; v.parentBasis = 'suggested'; }
    }
    this.store.transaction(() => {
      if (status === 'active') this.activate(request.workspaceId, targetId);
      // Parents may follow their children in the batch, so link after every row exists.
      const insert = this.store.db.prepare('INSERT INTO instruction_versions (id, workspaceId, documentId, revisionId, label, kind, target, status, parentId, relation, parentBasis, note, createdAt, deployedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, NULL)');
      for (const v of added) insert.run(v.id, v.workspaceId, v.documentId, v.revisionId, v.label, v.kind, v.target, v.status, v.relation, v.parentBasis, v.note, v.createdAt);
      for (const v of added) if (v.parentId) this.store.db.prepare('UPDATE instruction_versions SET parentId=? WHERE id=?').run(v.parentId, v.id);
    });
    return this.list(request.workspaceId);
  }
  patch(workspaceId: string, id: string, body: any) {
    if (!body || typeof body !== 'object' || Object.keys(body).some(k => !['workspaceId', 'label', 'kind', 'target', 'status', 'parentId', 'relation', 'note'].includes(k))) throw new WorkspaceError('Trường chỉnh sửa không hợp lệ.');
    this.store.transaction(() => {
      const rows = this.rows(workspaceId), next = { ...this.row(workspaceId, id) };
      if (body.label !== undefined) next.label = label(body.label);
      if (body.kind !== undefined) next.kind = choice(body.kind, kinds, 'Loại phiên bản') as Row['kind'];
      if (body.target !== undefined) next.target = target(body.target);
      if (body.status !== undefined) next.status = choice(body.status, statuses, 'Trạng thái') as Row['status'];
      if (body.relation !== undefined) next.relation = choice(body.relation, relations, 'Quan hệ') as Row['relation'];
      if (body.note !== undefined) { if (typeof body.note !== 'string' || body.note.length > 4000) throw new WorkspaceError('Ghi chú tối đa 4000 ký tự.'); next.note = body.note; }
      if (body.parentId !== undefined) {
        if (body.parentId !== null) {
          // Following parents upward must never return here.
          const seen = new Set<string>();
          for (let cursor: string | null = this.row(workspaceId, body.parentId).id; cursor && !seen.has(cursor); cursor = rows.find(v => v.id === cursor)!.parentId) {
            if (cursor === id) throw new WorkspaceError('Bản cha tạo thành vòng lặp lineage.');
            seen.add(cursor);
          }
        }
        next.parentId = body.parentId; next.parentBasis = 'confirmed';
      }
      this.unique(rows, next.label, next.target, id);
      const current = rows.find(v => v.id === id)!;
      if (next.status === 'active' && (current.status !== 'active' || current.target !== next.target)) this.activate(workspaceId, next.target);
      this.store.db.prepare('UPDATE instruction_versions SET label=?, kind=?, target=?, status=?, parentId=?, relation=?, parentBasis=?, note=? WHERE id=?')
        .run(next.label, next.kind, next.target, next.status, next.parentId, next.relation, next.parentBasis, next.note, id);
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
    const children = this.rows(workspaceId).filter(v => v.parentId === id);
    if (children.length) throw new WorkspaceError(`Còn phiên bản nhận bản này làm cha: ${children.map(v => v.label).join(', ')}. Hãy đổi bản cha trước.`, 409);
    this.store.db.prepare('DELETE FROM instruction_versions WHERE id=?').run(id);
    return this.list(workspaceId);
  }
}
