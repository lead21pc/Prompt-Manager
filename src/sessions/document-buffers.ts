// The unsaved text of every document: the browser copy that takes each keystroke, the ordered writes to the data
// folder behind it, and the document panels that read and save through them.
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { api } from '../api';
import { UiError } from '../settings';
import type { Message } from '../settings';
import { keep } from '../storage';
import type { Draft as StoredDraft, WorkspaceDocument, OpenDocument } from '../workspace-types';
import { DraftWriter } from './draft-writer';
import { draftKey, normalized } from './workspace-storage';
import type { Draft } from './workspace-storage';

export function useDraftBuffers(setNotices: Dispatch<SetStateAction<Record<'simple' | 'advanced', Message>>>) {
  const [unsaved, setUnsaved] = useState<Set<string>>(new Set());
  /** The browser store takes every keystroke at once; the data folder on disk follows a moment later, in order. */
  const buffers = useRef(new Map<string, Draft>());
  const mark = (id: string, on: boolean) =>
    setUnsaved(previous => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const [writerQueue] = useState(
    () =>
      new DraftWriter(
        (id, value) => api(`/documents/${id}/draft`, value || {}, value ? 'PUT' : 'DELETE'),
        () => {
          const warning: Message = [
            'Chưa ghi được bản nháp vào thư mục dữ liệu. Bản nháp vẫn nằm trong app; hãy lưu file sớm.',
            'The draft could not be written to the data folder. It is still in the app; save the file soon.',
          ];
          setNotices({ simple: warning, advanced: warning });
        },
      ),
  );
  const flush = () => writerQueue.flush();
  function forget(id: string) {
    buffers.current.delete(id);
    localStorage.removeItem(draftKey(id));
    mark(id, false);
    return writerQueue.forget(id).then(
      () => true,
      () => true,
    );
  }
  useEffect(
    () => () => {
      void writerQueue.flush();
    },
    [writerQueue],
  );
  return { buffers, unsaved, setUnsaved, mark, writerQueue, flush, forget };
}

type Buffers = ReturnType<typeof useDraftBuffers>;

/** Each document shown in a panel, with its draft, whether it is being saved, and a version that moves on every change. */
export function useDocumentPanels({
  buffers,
  writerQueue,
  flush,
  forget,
  mark,
  patchDocument,
  opened,
  setOpened,
  setDraft,
  load,
}: Pick<Buffers, 'buffers' | 'writerQueue' | 'flush' | 'forget' | 'mark'> & {
  patchDocument: (doc: WorkspaceDocument) => void;
  opened: OpenDocument | null;
  setOpened: Dispatch<SetStateAction<OpenDocument | null>>;
  setDraft: Dispatch<SetStateAction<Draft | null>>;
  load: (id: string, line?: number, caret?: number, panelOnly?: boolean) => Promise<void>;
}) {
  const panelDocuments = useRef(new Map<string, OpenDocument>()),
    panelLoads = useRef(new Map<string, Promise<void>>());
  const panelVersions = useRef(new Map<string, number>());
  const [panelVersion, setPanelVersion] = useState(0),
    [panelBusy, setPanelBusy] = useState<Set<string>>(new Set());
  const changedPanels = (id?: string) => {
    if (id) panelVersions.current.set(id, (panelVersions.current.get(id) || 0) + 1);
    setPanelVersion(n => n + 1);
  };
  function documentPanel(id: string) {
    const data = panelDocuments.current.get(id);
    return data
      ? {
          opened: data,
          draft: buffers.current.get(id) || { content: normalized(data.content), expectedHash: data.hash },
          busy: panelBusy.has(id),
          version: panelVersions.current.get(id) || 0,
        }
      : null;
  }
  function changePanel(id: string, content: string) {
    const panel = documentPanel(id);
    if (!panel || panelBusy.has(id)) return;
    if (panel.draft.content === content) return;
    const next = { ...panel.draft, content };
    buffers.current.set(id, next);
    changedPanels(id);
    if (opened?.document.id === id) setDraft(next);
    if (content === normalized(panel.opened.content) && next.expectedHash === panel.opened.hash) {
      void forget(id);
      return;
    }
    // An outdated browser copy would win over the disk copy when the file is opened again, so a failed write removes it.
    if (!keep(draftKey(id), next)) localStorage.removeItem(draftKey(id));
    mark(id, true);
    writerQueue.schedule(id, next);
  }
  function loadPanel(id: string, force = false) {
    if (!force && panelDocuments.current.has(id)) return Promise.resolve();
    if (panelLoads.current.has(id)) return panelLoads.current.get(id)!;
    const promise = load(id, undefined, undefined, true).finally(() => panelLoads.current.delete(id));
    panelLoads.current.set(id, promise);
    return promise;
  }
  async function savePanel(id: string) {
    if (panelBusy.has(id)) throw new UiError(['File đang được lưu.', 'This file is being saved.']);
    setPanelBusy(ids => new Set([...ids, id]));
    try {
      await flush();
      const panel = documentPanel(id);
      if (!panel) throw new Error('Tài liệu không tồn tại.');
      const data = await writerQueue.run(() => api<OpenDocument>(`/documents/${id}`, panel.draft, 'PUT'));
      writerQueue.cancel(id);
      buffers.current.delete(id);
      localStorage.removeItem(draftKey(id));
      mark(id, false);
      panelDocuments.current.set(id, data);
      changedPanels(id);
      patchDocument(data.document);
      setOpened(previous => (previous?.document.id === id ? data : previous));
      if (opened?.document.id === id) setDraft({ content: normalized(data.content), expectedHash: data.hash });
      return data;
    } finally {
      setPanelBusy(ids => {
        const next = new Set(ids);
        next.delete(id);
        return next;
      });
    }
  }
  async function restorePanel(id: string, recoveryId: string) {
    if (!(await flush()))
      throw new UiError([
        'Chưa ghi được bản khôi phục nên chưa thay bản nháp.',
        'The recovery copy could not be written, so the draft was not replaced.',
      ]);
    const panel = documentPanel(id);
    if (!panel) return;
    const restored = await writerQueue.run(() =>
      api<StoredDraft>(`/documents/${id}/draft/restore`, { recoveryId, previous: panel.draft }),
    );
    changePanel(id, restored.content);
  }
  function updatePanel(data: OpenDocument) {
    panelDocuments.current.set(data.document.id, data);
    changedPanels(data.document.id);
    setOpened(previous => (previous?.document.id === data.document.id ? data : previous));
  }
  return {
    panelDocuments,
    changedPanels,
    panelVersion,
    documentPanel,
    changePanel,
    loadPanel,
    savePanel,
    restorePanel,
    updatePanel,
  };
}
