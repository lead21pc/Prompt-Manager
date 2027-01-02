import { useState } from 'react';
import { api } from '../api';
import { keep } from '../storage';
import type { Workspace, WorkspaceDocument } from '../workspace-types';
import { FOLDERS } from './workspace-storage';

/** The folders the app knows, the documents read from each, the ones listed in Compare, and what could not be read. */
export function useFolderLists() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  /** Every folder read in this session. Write, Versions and Changelog work in the active one; Compare can use them all. */
  const [loaded, setLoaded] = useState<Record<string, WorkspaceDocument[]>>({}),
    [shown, setShown] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  async function read(id: string, activate: boolean) {
    const data = await api<{ documents: WorkspaceDocument[]; errors: string[] }>(`/workspaces/${id}/scan`, {
      activate,
    });
    setLoaded(previous => ({ ...previous, [id]: data.documents }));
    return data;
  }
  async function scan(id: string, report = setWarnings as (errors: string[]) => void) {
    const data = await read(id, true);
    setWarnings(data.errors);
    report(data.errors);
    return data.documents;
  }
  /** Reads folders for Compare without touching the one being written in. One that cannot be read does not stop the others. */
  async function readAll(ids: string[], known = workspaces, earlier: string[] = []) {
    const results = await Promise.allSettled(ids.map(id => read(id, false)));
    setWarnings([
      ...earlier,
      ...results.flatMap((r, i) =>
        r.status === 'fulfilled'
          ? r.value.errors
          : [`${known.find(w => w.id === ids[i])?.rootPath || ids[i]}: ${(r.reason as Error).message}`],
      ),
    ]);
    return results.flatMap(r => (r.status === 'fulfilled' ? r.value.documents : []));
  }
  const patchDocument = (doc: WorkspaceDocument) =>
    setLoaded(previous => ({
      ...previous,
      [doc.workspaceId]: (previous[doc.workspaceId] || []).map(d => (d.id === doc.id ? doc : d)),
    }));
  const show = (...ids: string[]) =>
    setShown(previous => {
      const next = [...new Set([...previous, ...ids])];
      keep(FOLDERS, next);
      return next;
    });
  const hide = (id: string) =>
    setShown(previous => {
      const next = previous.filter(other => other !== id);
      keep(FOLDERS, next);
      return next;
    });
  const folder = (id: string) => {
    const root = workspaces.find(w => w.id === id)?.rootPath || '';
    return root.split(/[\\/]/).filter(Boolean).at(-1) || root;
  };
  return {
    workspaces,
    setWorkspaces,
    loaded,
    shown,
    setShown,
    warnings,
    setWarnings,
    read,
    scan,
    readAll,
    patchDocument,
    show,
    hide,
    folder,
  };
}
