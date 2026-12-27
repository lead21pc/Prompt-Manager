import fs from 'node:fs';
import path from 'node:path';
import { buildExports, exportProblems } from '../src/export-formats';
import type { ExportFormat } from '../src/export-formats';
import { WorkspaceError, WorkspaceStore } from './workspace';

export type ExportResult = { folder: string; files: { format: ExportFormat; path: string; status: 'new' | 'written' | 'exists' }[] };
const inside = (root: string, target: string) => { const rel = path.relative(root, target); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };

/**
 * Writes the saved text of a document where each chosen tool reads it, under a folder the person picked.
 * A file that is already there is left as it is and reported; nothing is ever replaced. dry only says what would happen.
 */
export function exportDocument(store: WorkspaceStore, body: any): ExportResult {
  const { documentId, folder, dry } = body || {};
  const request = { formats: Array.isArray(body?.formats) ? body.formats : [], name: typeof body?.name === 'string' ? body.name : '', description: typeof body?.description === 'string' ? body.description : '' };
  const problem = exportProblems(request)[0];
  if (problem) throw new WorkspaceError(problem[0]);
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) throw new WorkspaceError('Cần đường dẫn thư mục tuyệt đối.');
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new WorkspaceError('Không tìm thấy thư mục để xuất.');
  const root = fs.realpathSync.native(folder);
  if (inside(fs.realpathSync.native(store.directory), root)) throw new WorkspaceError('Không xuất vào thư mục metadata của app.');
  const opened = store.open(String(documentId || ''));
  const files = buildExports(opened.content, opened.document.relativePath, request);
  return { folder: root, files: files.map(file => {
    const parts = file.path.split('/'), target = path.join(root, ...parts);
    let at = root;
    for (const part of parts.slice(0, -1)) {
      at = path.join(at, part);
      if (!fs.existsSync(at)) { if (dry) break; fs.mkdirSync(at); }
      const stat = fs.lstatSync(at);
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new WorkspaceError('Không mở symlink/junction.');
    }
    if (fs.existsSync(target) || isLink(target)) return { format: file.format, path: file.path, status: 'exists' as const };
    if (dry) return { format: file.format, path: file.path, status: 'new' as const };
    try {
      const fd = fs.openSync(target, 'wx');
      try { fs.writeFileSync(fd, file.content); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    } catch (error: any) {
      if (error.code === 'EEXIST') return { format: file.format, path: file.path, status: 'exists' as const };
      throw error;
    }
    return { format: file.format, path: file.path, status: 'written' as const };
  }) };
}
function isLink(target: string) { try { return fs.lstatSync(target).isSymbolicLink(); } catch { return false; } }
