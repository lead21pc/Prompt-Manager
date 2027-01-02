import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { UiError, resolveInitialWorkbench, setSettings, toMessage, useUi } from '../settings';
import type { Message, Tab } from '../settings';
import { keep, stored } from '../storage';
import type { DocumentKind } from '../document-kind';
import type { RecordedChange } from '../changelog-types';
import type { TextSelection, OperationRequest } from '../operation-types';
import type {
  Draft as StoredDraft,
  Workspace,
  WorkspaceDocument,
  OpenDocument,
  SearchHit,
  DocumentDiff,
  DocumentComparison,
} from '../workspace-types';
import { emptyComparison } from './comparison-selection';
import type { ComparisonSide } from './comparison-selection';
import { useSectionAuditSession } from './section-audit-session';
import { useManualCheckSession } from './manual-check-session';
import { useCompareReviewSession } from './compare-review-session';
import { useBehaviorSession } from './behavior-session';
import { usePromptSession } from './prompt-session';
import { DraftWriter } from './draft-writer';
import { useComparisonSession } from './comparison-session';
import { useOperationSession } from './operation-session';
import { useStudioSession } from './studio-session';
import { useTrialSession } from './trial-session';
import { ModuleRuntimeProvider } from '../components/ModuleRuntime';
import type { GraphSnapshot } from '../graph';
const NONE: WorkspaceDocument[] = [];
const normalized = (text: string) => text.replace(/\r\n/g, '\n');
const draftKey = (id: string) => `document-draft-${id}`;
type Draft = { content: string; expectedHash: string };
/** Files opened lately, newest first, and where the caret was in the newest: the app starts again from there. */
const RECENT = 'pm-recent',
  CARET = 'pm-caret';
const SIMPLE_DOCUMENT = 'pm-simple-document',
  CANVAS_DOCUMENT = 'pm-canvas-document';
const lastDocuments = (key: string): Record<string, string> => {
  const value = stored<any>(key, {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
};
const rememberDocument = (key: string, workspaceId: string, documentId: string) =>
  keep(key, { ...lastDocuments(key), [workspaceId]: documentId });
/** Folders listed in Compare, in the order they were opened. */
const FOLDERS = 'pm-folders';
const recent = () => {
  const list = stored<unknown>(RECENT, []);
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
};
function useWorkspaceController(tab: Tab) {
  const { L, say, when, n, adv, files, lang, area, split, workbench } = useUi();
  const [recorded, setRecorded] = useState<RecordedChange | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [active, setActive] = useState('');
  const [logWorkspace, setLogWorkspace] = useState('');
  useEffect(() => setLogWorkspace(''), [active]);
  const [initialized, setInitialized] = useState(false);
  const [canvasNavigation, setCanvasNavigation] = useState({ workspaceId: '', restore: true });
  const [root, setRoot] = useState('');
  /** Every folder read in this session. Write, Versions and Changelog work in the active one; Compare can use them all. */
  const [loaded, setLoaded] = useState<Record<string, WorkspaceDocument[]>>({}),
    [shown, setShown] = useState<string[]>([]);
  const documents = loaded[active] || NONE,
    everything = useMemo(() => Object.values(loaded).flat(), [loaded]);
  const [filter, setFilter] = useState('');
  const [comparison, setComparison] = useState(emptyComparison);
  const [opened, setOpened] = useState<OpenDocument | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [errors, setErrors] = useState<Record<'simple' | 'advanced', Message>>({ simple: '', advanced: '' });
  const setError = (value: Message) => setErrors(previous => ({ ...previous, [workbench]: value }));
  const errorFor = (mode: 'simple' | 'advanced') => errors[mode],
    error = errorFor(workbench);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notices, setNotices] = useState<Record<'simple' | 'advanced', Message>>({ simple: '', advanced: '' });
  const setNotice = (value: Message) => setNotices(previous => ({ ...previous, [workbench]: value }));
  const noticeFor = (mode: 'simple' | 'advanced') => notices[mode],
    notice = noticeFor(workbench);
  const [busy, setBusy] = useState(false);
  const [oldId, setOldId] = useState(''),
    [newId, setNewId] = useState('');
  const [diff, setDiff] = useState<DocumentDiff | null>(null);
  const [snapshot, setSnapshot] = useState<{ id: string; content: string } | null>(null);
  const [pendingSelection, setPendingSelection] = useState<TextSelection | null>(null);
  const [operationDiff, setOperationDiff] = useState<OperationRequest['diff']>();
  useEffect(() => {
    setPendingSelection(null);
  }, [active]);
  function capture(range: TextSelection['range'], text: string, source: TextSelection['source'], hash: string) {
    if (!opened || range.end <= range.start) return;
    setPendingSelection({
      documentId: opened.document.id,
      source,
      contentHash: hash,
      range,
      selectedText: text.slice(range.start, range.end),
    });
  }
  const [unsaved, setUnsaved] = useState<Set<string>>(new Set()),
    [recovery, setRecovery] = useState(false),
    [exporting, setExporting] = useState(false),
    [history, setHistory] = useState(false),
    [fileName, setFileName] = useState('');
  /** The browser store takes every keystroke at once; the data folder on disk follows a moment later, in order. */
  const buffers = useRef(new Map<string, Draft>());
  const panelDocuments = useRef(new Map<string, OpenDocument>()),
    panelLoads = useRef(new Map<string, Promise<void>>());
  const panelVersions = useRef(new Map<string, number>());
  const [panelVersion, setPanelVersion] = useState(0),
    [panelBusy, setPanelBusy] = useState<Set<string>>(new Set());
  const changedPanels = (id?: string) => {
    if (id) panelVersions.current.set(id, (panelVersions.current.get(id) || 0) + 1);
    setPanelVersion(n => n + 1);
  };
  const positions = useRef(new Map<string, { start: number; end: number; top: number }>());
  const rememberPosition = (id: string, position: { start: number; end: number; top: number }) => {
    positions.current.set(id, position);
  };
  const positionFor = (id: string) => positions.current.get(id);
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
  async function settle() {
    if (!(await flush()) && opened && dirty && localStorage.getItem(draftKey(opened.document.id)) === null)
      throw new UiError([
        'Chưa cất được bản nháp ở đâu cả nên app chưa rời file này. Hãy lưu file hoặc sao chép nội dung trước.',
        'The draft could not be stored anywhere, so the app has not left this file. Save the file or copy its text first.',
      ]);
  }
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
  const [navigation, setNavigation] = useState<{
    documentId: string;
    line: number;
    text: string;
    focus: boolean;
  } | null>(null);
  const dirty = !!opened && !!draft && draft.content !== normalized(opened.content);
  const external = opened && documents.find(d => d.id === opened.document.id)?.currentHash !== opened.hash;

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setBusy(false);
    }
  }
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
  /** A folder just opened: list its drafts, and return to the file that was open last if it lives here. */
  async function enter(id: string, report?: (errors: string[]) => void) {
    const data = await read(id, false),
      list = data.documents,
      drafts = await api<StoredDraft[]>(`/workspaces/${id}/drafts`);
    await api(`/workspaces/${id}/activate`, {});
    setWarnings(data.errors);
    report?.(data.errors);
    setUnsaved(
      new Set([
        ...drafts.map(d => d.documentId),
        ...list.map(d => d.id).filter(doc => localStorage.getItem(draftKey(doc)) !== null),
      ]),
    );
    return list.find(d => d.id === lastDocuments(SIMPLE_DOCUMENT)[id] && !d.missing) || resumable(list)[0];
  }
  const resumable = (list: WorkspaceDocument[]) =>
    recent().flatMap(id => list.find(d => d.id === id && !d.missing) || []);
  useEffect(() => {
    void perform(async () => {
      const data = await api<{ workspaces: Workspace[]; activeWorkspaceId?: string }>('/workspaces');
      setWorkspaces(data.workspaces);
      const saved = stored<unknown>(FOLDERS, null),
        open = (Array.isArray(saved) ? saved : [data.activeWorkspaceId]).filter(id =>
          data.workspaces.some(w => w.id === id),
        ) as string[];
      // First of all, so a folder that is away right now does not cost the list of the others.
      setShown(open);
      let earlier: string[] = [];
      if (data.activeWorkspaceId)
        try {
          setActive(data.activeWorkspaceId);
          const last = await enter(data.activeWorkspaceId, errors => {
              earlier = errors;
            }),
            caret = stored<{ id?: string; at?: number }>(CARET, {});
          if (last && (last.id === recent()[0] || last.id === lastDocuments(SIMPLE_DOCUMENT)[data.activeWorkspaceId]))
            await load(last.id, undefined, caret.id === last.id && Number.isInteger(caret.at) ? caret.at : undefined);
        } catch (e) {
          setError(toMessage(e));
        }
      const others = open.filter(id => id !== data.activeWorkspaceId);
      if (others.length) await readAll(others, data.workspaces, earlier);
    }).finally(() => setInitialized(true));
  }, []);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty || buffers.current.size) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  function goLine(line: number, text: string, focus = true, documentId = opened?.document.id || '') {
    setNavigation({ documentId, line, text, focus });
  }
  async function openDocument(id: string, line?: number) {
    if (line) setSettings({ tab: 'edit' });
    await perform(() => load(id, line));
  }
  async function load(id: string, line?: number, caret?: number, panelOnly = false) {
    await settle();
    const data = await api<OpenDocument>(`/documents/${id}`),
      saved = localStorage.getItem(draftKey(id));
    // The browser copy is the newer one. The copy on disk covers a store that was cleared, full or damaged.
    let restored: Draft | null = buffers.current.get(id) || null,
      damaged = false;
    if (saved && !restored) {
      try {
        const value = JSON.parse(saved);
        if (typeof value.content === 'string' && typeof value.expectedHash === 'string') restored = value;
      } catch {
        /* Handled below. */
      }
      damaged = !restored;
    }
    if (!restored) {
      const onDisk = await api<StoredDraft | null>(`/documents/${id}/draft`);
      if (onDisk) restored = { content: onDisk.content, expectedHash: onDisk.expectedHash };
    }
    if (damaged && !restored)
      throw new UiError([
        'Draft không hợp lệ; chưa ghi đè dữ liệu.',
        'The stored draft is not valid; nothing was overwritten.',
      ]);
    // A draft that says the same as the file is finished work, not a draft.
    if (restored && restored.content === normalized(data.content)) {
      restored = null;
      void forget(id);
    }
    if (restored) buffers.current.set(id, restored);
    else buffers.current.delete(id);
    panelDocuments.current.set(id, data);
    changedPanels(id);
    if (panelOnly) {
      mark(id, !!restored);
      patchDocument(data.document);
      return;
    }
    setOpened(data);
    setDraft(restored || { content: normalized(data.content), expectedHash: data.hash });
    setRecovery(false);
    setExporting(false);
    mark(id, !!restored);
    setOldId(data.revisions.at(-2)?.id || data.revisions[0]?.id || '');
    setNewId(data.revisions.at(-1)?.id || '');
    setDiff(null);
    setSnapshot(null);
    patchDocument(data.document);
    keep(RECENT, [id, ...recent().filter(other => other !== id)].slice(0, 30));
    if (workbench === 'simple') rememberDocument(SIMPLE_DOCUMENT, data.document.workspaceId, id);
    if (data.document.kind) setSettings({ area: data.document.kind });
    setNotice(
      restored
        ? restored.expectedHash !== data.hash
          ? [
              'Đã phục hồi draft; file trên đĩa đã thay đổi. Lưu sẽ bị chặn để tránh ghi đè.',
              'Your draft was restored, but the file on disk has changed. Saving is blocked so nothing is overwritten.',
            ]
          : ['Đã phục hồi draft chưa lưu.', 'Your unsaved draft was restored.']
        : '',
    );
    const shown = restored?.content ?? normalized(data.content);
    if (line) goLine(line, shown, true, id);
    else if (caret) goLine(shown.slice(0, caret).split('\n').length, shown, false, id);
  }
  // Plugins with file.read see the open file through the bridge; draft.write goes through the same path as typing.
  function changeContent(content: string) {
    if (!opened || !draft) return;
    changePanel(opened.document.id, content);
  }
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
  function close() {
    void flush();
    setOpened(null);
    setDraft(null);
    setDiff(null);
    setSnapshot(null);
    setRecovery(false);
  }
  /** The tools stay the same in every area; the list, the side panel and the file you were in change with it. */
  function pickArea(next: DocumentKind) {
    setSettings({ area: next, tab: 'edit' });
    if (opened && (!opened.document.kind || opened.document.kind === next)) return;
    const last = resumable(documents).find(d => d.kind === next);
    if (last) void openDocument(last.id);
    else
      void perform(async () => {
        await settle();
        close();
      });
  }
  async function createFile(onCreated?: (id: string) => void) {
    const name = fileName.trim(),
      relativePath = /\.[a-z]+$/i.test(name) ? name : `${name}.md`;
    const made = await api<WorkspaceDocument>(`/workspaces/${active}/files`, { relativePath, kind: area });
    setFileName('');
    await scan(active);
    await load(made.id, undefined, undefined, !!onCreated);
    onCreated?.(made.id);
    setSettings({ [`${workbench}Tab`]: 'edit' });
  }
  async function selectWorkspace(id: string, restoreCanvas = true) {
    let selected = false;
    await perform(async () => {
      await activateWorkspace(id, restoreCanvas);
      selected = true;
    });
    return selected;
  }
  async function activateWorkspace(id: string, restoreCanvas = true) {
    await settle();
    await enter(id);
    close();
    setCanvasNavigation({ workspaceId: id, restore: restoreCanvas });
    setActive(id);
    show(id);
    setHits([]);
    setSearched(false);
    setFilter('');
  }
  async function createBoard(name: string, snapshot?: GraphSnapshot) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await settle();
      const w = await api<Workspace>('/boards', { name, ...(snapshot ? { snapshot } : {}) });
      setWorkspaces(prev => [w, ...prev]);
      show(w.id);
      await activateWorkspace(w.id);
      setSettings({ workbench, tab: 'edit', files: true });
    } finally {
      setBusy(false);
    }
  }
  /** From Compare, a further folder is only listed there; anywhere else it becomes the folder you work in. */
  async function registerWorkspace(rootPath: string, activateAs?: boolean) {
    const activate = !active || (activateAs ?? tab !== 'diff');
    if (activate) await settle();
    const w = await api<Workspace>('/workspaces', { rootPath, activate: false });
    setWorkspaces(prev => [w, ...prev.filter(p => p.id !== w.id)]);
    setRoot('');
    show(w.id);
    if (!activate) {
      await read(w.id, false).then(data => setWarnings(data.errors));
      return;
    }
    await activateWorkspace(w.id);
  }
  async function saveFile() {
    if (!opened || !draft) return;
    await perform(async () => {
      const data = await savePanel(opened.document.id);
      setOldId(data.revisions.at(-2)?.id || data.revisions[0].id);
      setNewId(data.revisions.at(-1)!.id);
      setDiff(null);
      setNotice(['Đã lưu file và xác nhận revision.', 'File saved and its revision confirmed.']);
    });
  }
  async function restoreDraft(recoveryId: string) {
    if (!opened || !draft) return;
    await perform(async () => {
      if (!(await flush()))
        throw new UiError([
          'Chưa ghi được bản khôi phục nên chưa thay bản nháp.',
          'The recovery copy could not be written, so the draft was not replaced.',
        ]);
      const restored = await writerQueue.run(() =>
        api<StoredDraft>(`/documents/${opened.document.id}/draft/restore`, { recoveryId, previous: draft }),
      );
      changeContent(restored.content);
      setRecovery(false);
      setNotice([
        'Đã đưa bản khôi phục vào bản nháp. File trên đĩa chưa đổi.',
        'The recovery copy is now your draft. The file on disk has not changed.',
      ]);
    });
  }
  const created = async (folder: string, id: string) => {
    if (folder === active) await scan(folder);
    else {
      await readAll([folder]);
      show(folder);
    }
    await load(id);
    setSettings({ tab: 'edit' });
  };
  const openLog = (id: string) => {
    setLogWorkspace(id);
    setSettings({ tab: 'log' });
  };
  const comparisonInput = {
    onRecorded: setRecorded,
    onFact: setOperationDiff,
    selection: comparison,
    setSelection: setComparison,
    documents: everything,
    load: async (ids: string[]) => {
      const known = workspaces.map(w => w.id),
        needed = ids.filter(id => known.includes(id));
      const fresh = await readAll(needed.filter(id => !loaded[id]));
      show(...needed);
      return [...everything, ...fresh];
    },
    onLoaded: (result: DocumentComparison) => {
      for (const source of [result.left, result.right]) {
        const doc = source.kind === 'current' && everything.find(d => d.id === source.documentId);
        if (doc)
          patchDocument({ ...doc, currentHash: source.contentHash, relativePath: source.relativePath, missing: 0 });
      }
    },
  };
  const operationInput = {
    visible: tab === 'audit',
    workspaceId: active,
    pending: pendingSelection,
    diff: operationDiff,
    documents,
    opened,
    draft: draft?.content,
    apply: (text: string) => {
      changeContent(text);
      setSettings({ tab: 'edit' });
    },
    created: async (id: string) => {
      await scan(active);
      await load(id);
      setSettings({ tab: 'edit' });
    },
  };
  return {
    tab,
    L,
    say,
    when,
    n,
    adv,
    files,
    workbench,
    initialized,
    canvasNavigation,
    documentPanel,
    changePanel,
    loadPanel,
    savePanel,
    restorePanel,
    updatePanel,
    panelVersion,
    lang,
    area,
    split,
    recorded,
    workspaces,
    active,
    root,
    logWorkspace,
    setRoot,
    loaded,
    shown,
    documents,
    everything,
    filter,
    setFilter,
    comparison,
    setComparison,
    opened,
    setOpened,
    draft,
    query,
    setQuery,
    hits,
    setHits,
    searched,
    setSearched,
    error,
    errorFor,
    noticeFor,
    warnings,
    setWarnings,
    notice,
    setNotice,
    busy,
    oldId,
    setOldId,
    newId,
    setNewId,
    diff,
    setDiff,
    snapshot,
    setSnapshot,
    pendingSelection,
    setPendingSelection,
    operationDiff,
    setOperationDiff,
    capture,
    unsaved,
    recovery,
    setRecovery,
    exporting,
    setExporting,
    history,
    setHistory,
    fileName,
    setFileName,
    flush,
    forget,
    navigation,
    dirty,
    external,
    perform,
    read,
    scan,
    readAll,
    patchDocument,
    show,
    hide,
    folder,
    resumable,
    goLine,
    openDocument,
    load,
    changeContent,
    close,
    pickArea,
    createFile,
    createBoard,
    selectWorkspace,
    registerWorkspace,
    saveFile,
    restoreDraft,
    created,
    openLog,
    comparisonInput,
    operationInput,
    rememberPosition,
    positionFor,
  };
}
export type Session = ReturnType<typeof useWorkspaceController> & {
  openCanvasDocument: (id: string, line?: number) => Promise<void>;
  toAdvanced: (kind: 'document' | 'comparison') => void;
  toSimple: (left: ComparisonSide, right?: ComparisonSide) => Promise<void>;
  sendToAudit?: () => void;
  setModuleSplit?: (value: number) => void;
  trialModel: ReturnType<typeof useTrialSession>;
  studioModel: ReturnType<typeof useStudioSession>;
  sectionModel: ReturnType<typeof useSectionAuditSession>;
  manualModel: ReturnType<typeof useManualCheckSession>;
  comparisonModel: ReturnType<typeof useComparisonSession>;
  operationModel: ReturnType<typeof useOperationSession>;
  promptModel: ReturnType<typeof usePromptSession>;
  reviewModel: ReturnType<typeof useCompareReviewSession>;
  behaviorModel: ReturnType<typeof useBehaviorSession>;
};
const Context = createContext<Session | null>(null);
export function WorkspaceScope({ value, children }: { value: Session; children: React.ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function WorkspaceSessionProvider({ children }: { children: React.ReactNode }) {
  const workspace = useWorkspaceController(useUi().tab);
  const latest = useRef(workspace);
  latest.current = workspace;
  const studioModel = useStudioSession();
  const comparisonModel = useComparisonSession({
      ...workspace.comparisonInput,
      publishContext: workspace.workbench === 'simple',
    }),
    operationModel = useOperationSession({
      ...workspace.operationInput,
      visible: workspace.tab === 'audit' && (workspace.workbench === 'simple' || studioModel.isOpen('audit')),
    });
  const trialModel = useTrialSession({
    workspaceId: workspace.active,
    currentDocumentId: workspace.opened?.document.id,
    initializing: !workspace.initialized,
    restoreCanvas: workspace.canvasNavigation.workspaceId !== workspace.active || workspace.canvasNavigation.restore,
    studio: studioModel,
    comparison: workspace.comparison,
    comparisonKey: comparisonModel.result
      ? `${comparisonModel.result.left.contentHash}:${comparisonModel.result.right.contentHash}:${comparisonModel.stale}`
      : '',
    setComparison: workspace.setComparison,
    hydrate: async ids => {
      const needed = ids.filter(id => workspace.workspaces.some(w => w.id === id) && !workspace.loaded[id]);
      if (needed.length) await workspace.readAll(needed);
    },
  });
  useEffect(() => {
    if (workspace.initialized && trialModel.ready && !trialModel.loading)
      resolveInitialWorkbench(!!trialModel.data.canvas);
  }, [workspace.initialized, trialModel.ready, trialModel.loading]);
  const material =
    operationModel.selections.length === 1 &&
    operationModel.mode === 'ai' &&
    !operationModel.stale(operationModel.selections[0])
      ? operationModel.selections[0]
      : null;
  const checks = operationModel.operation === 'audit' ? operationModel.own.set : null;
  const sectionModel = useSectionAuditSession({
    material,
    workspaceId: workspace.active,
    provider: operationModel.provider,
    model: operationModel.model,
    userRequest: operationModel.userRequest,
    checks: checks ? { name: checks.path, key: checks.key, checks: checks.checks } : undefined,
  });
  const selected = operationModel.selections[0],
    own = operationModel.own.set;
  const selectionKey = selected ? `${selected.contentHash}:${selected.range.start}-${selected.range.end}` : '';
  const manualKey = own ? `manual-check-${own.key.split(':')[0]}-${selectionKey}` : `manual-check-${selectionKey}`;
  const manualModel = useManualCheckSession(manualKey);
  const promptModel = usePromptSession({
    documentId: workspace.opened?.document.id || '',
    value: workspace.draft?.content || '',
    kind: workspace.opened?.document.kind || workspace.area,
  });
  const compared = comparisonModel.result;
  const reviewDiff = compared
    ? {
        left: comparisonModel.source(compared.left),
        right: comparisonModel.source(compared.right),
        leftHash: compared.left.contentHash,
        rightHash: compared.right.contentHash,
      }
    : null;
  const reviewModel = useCompareReviewSession({ result: compared, diff: reviewDiff, workspaceId: workspace.active });
  const behaviorModel = useBehaviorSession({
    left: reviewDiff?.left,
    right: reviewDiff?.right,
    leftHash: reviewDiff?.leftHash || '',
    rightHash: reviewDiff?.rightHash || '',
    workspaceId: compared ? comparisonModel.owner(compared.right.documentId) || workspace.active : '',
    documents: workspace.everything,
    created: workspace.created,
  });
  const openDocument: typeof workspace.openDocument = (id, line) => {
    if (workspace.workbench === 'advanced') {
      const panelId = studioModel.open('reader');
      studioModel.patch(panelId, { documentId: id });
    }
    return workspace.openDocument(id, line);
  };
  const created: typeof workspace.created = async (folder, id) => {
    await workspace.created(folder, id);
    if (workspace.workbench === 'advanced') {
      const panelId = studioModel.open('reader');
      studioModel.patch(panelId, { documentId: id });
    }
  };
  const createFile: typeof workspace.createFile = () =>
    workspace.createFile(
      workspace.workbench === 'advanced'
        ? id => {
            rememberDocument(CANVAS_DOCUMENT, workspace.active, id);
            keep(RECENT, [id, ...recent().filter(other => other !== id)].slice(0, 30));
            if (latest.current.workbench === 'advanced' && latest.current.active === workspace.active) {
              const panelId = studioModel.open('reader');
              studioModel.patch(panelId, { documentId: id });
            }
          }
        : undefined,
    );
  const openCanvasDocument = async (id: string, line?: number) => {
    await workspace.perform(async () => {
      await workspace.loadPanel(id, true);
      if (latest.current.workbench !== 'advanced' || latest.current.active !== workspace.active) return;
      rememberDocument(CANVAS_DOCUMENT, workspace.active, id);
      keep(RECENT, [id, ...recent().filter(other => other !== id)].slice(0, 30));
      const unwired = (id: string) => !studioModel.edges.some(e => e.target === id && e.targetHandle === 'source');
      const existing =
        studioModel.nodes.find(
          n => ['reader', 'editor'].includes(n.data.role) && n.data.params.documentId === id && unwired(n.id),
        ) || studioModel.nodes.find(n => n.data.role === 'reader' && unwired(n.id));
      const panelId = existing
        ? studioModel.open(existing.id)
        : studioModel.add('reader', undefined, { documentId: id });
      if (existing && existing.data.params.documentId !== id) studioModel.patch(panelId, { documentId: id });
      if (line) workspace.goLine(line, workspace.documentPanel(id)!.draft.content, true, id);
      studioModel.focus(panelId);
      setSettings({ tab: 'edit' });
    });
  };
  const toAdvanced = (kind: 'document' | 'comparison') => {
    if (kind === 'document') {
      if (!workspace.opened) return;
      const id = workspace.opened.document.id,
        existing = studioModel.nodes.find(
          n =>
            ['reader', 'editor'].includes(n.data.role) &&
            n.data.params.documentId === id &&
            !studioModel.edges.some(e => e.target === n.id && e.targetHandle === 'source'),
        );
      if (existing) studioModel.open(existing.id);
      else studioModel.add('reader', undefined, { documentId: id });
    } else {
      const selection = { ...workspace.comparison, run: 0 },
        existing = studioModel.nodes.find(
          n =>
            n.data.role === 'diff' &&
            JSON.stringify([n.data.params.selection?.left, n.data.params.selection?.right]) ===
              JSON.stringify([selection.left, selection.right]) &&
            !studioModel.edges.some(e => e.target === n.id && ['A', 'B'].includes(e.targetHandle)),
        );
      if (existing) studioModel.open(existing.id);
      else studioModel.add('diff', undefined, { selection, expanded: true });
    }
    setSettings({ workbench: 'advanced', tab: kind === 'document' ? 'edit' : 'diff' });
  };
  const toSimple = async (left: ComparisonSide, right?: ComparisonSide) => {
    if (!right && left.documentId && !left.revisionId) {
      await workspace.perform(async () => {
        const owner = workspace.everything.find(d => d.id === left.documentId)?.workspaceId;
        if (owner && owner !== workspace.active && !(await workspace.selectWorkspace(owner))) return;
        await workspace.load(left.documentId);
        rememberDocument(
          SIMPLE_DOCUMENT,
          workspace.documentPanel(left.documentId)!.opened.document.workspaceId,
          left.documentId,
        );
        if (latest.current.workbench === workspace.workbench) setSettings({ workbench: 'simple', tab: 'edit' });
      });
      return;
    }
    const next = {
      ...workspace.comparison,
      left: { ...left },
      right: right ? { ...right } : workspace.comparison.right,
      run: 0,
    };
    if (
      JSON.stringify([next.left, next.right]) !==
        JSON.stringify([workspace.comparison.left, workspace.comparison.right]) &&
      [workspace.comparison.left, workspace.comparison.right].some(s => s.documentId || s.text) &&
      !window.confirm(
        workspace.L(
          'Thay nguồn trong khung So sánh của Simple bằng nguồn từ module này? Nội dung file và bản nháp không đổi.',
          'Replace the sources in Simple Compare with this module’s sources? Files and drafts stay unchanged.',
        ),
      )
    )
      return;
    next.candidates = [...new Set([...next.candidates, left.documentId, right?.documentId || ''].filter(Boolean))];
    workspace.setComparison(next);
    setSettings({ workbench: 'simple', tab: 'diff' });
  };
  const initialReader = useRef(workspace.workbench === 'advanced');
  useEffect(() => {
    if (!workspace.initialized || !trialModel.ready || trialModel.loading) return;
    const documentId =
      workspace.documents.find(d => d.id === lastDocuments(CANVAS_DOCUMENT)[workspace.active] && !d.missing)?.id ||
      workspace.opened?.document.id;
    if (
      initialReader.current &&
      workspace.workbench === 'advanced' &&
      !trialModel.data.canvas &&
      documentId &&
      !studioModel.nodes.some(n => n.data.role === 'editor' || n.data.role === 'reader')
    ) {
      const id = studioModel.open('reader', undefined, false);
      studioModel.patch(id, { documentId });
    }
    initialReader.current = false;
  }, [workspace.initialized, trialModel.ready, trialModel.loading, workspace.opened?.document.id]);
  return (
    <Context.Provider
      value={{
        ...workspace,
        openDocument,
        openCanvasDocument,
        toAdvanced,
        toSimple,
        created,
        createFile,
        studioModel,
        trialModel,
        comparisonModel,
        operationModel,
        promptModel,
        reviewModel,
        behaviorModel,
        sectionModel,
        manualModel,
      }}
    >
      <ModuleRuntimeProvider>{children}</ModuleRuntimeProvider>
    </Context.Provider>
  );
}
export function useWorkspaceSession() {
  const session = useContext(Context);
  if (!session) throw new Error('WorkspaceSessionProvider is required');
  return session;
}
