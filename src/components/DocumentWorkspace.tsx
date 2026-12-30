import React, { useEffect, useMemo, useRef, useState } from 'react';
import OperationPanel from './OperationPanel';
import ChangelogPanel from './ChangelogPanel';
import ComparisonPanel, { emptyComparison, tick } from './ComparisonPanel';
import FileTree from './FileTree';
import Home from './Home';
import RecoveryPanel from './RecoveryPanel';
import ExportPanel from './ExportPanel';
import PluginFrame from './PluginFrame';
import { setPluginContext, usePlugins } from '../plugin-host';
import { live } from '../plugin-types';
import SidePane from './PromptTools';
import VersionPanel from './VersionPanel';
import { PhysicalDiff } from './PhysicalDiff';
import { ExpandButton, usePopout } from './popout';
import { api } from '../api';
import { AREAS, UiError, setSettings, toMessage, useUi } from '../settings';
import { keep, stored } from '../storage';
import { KINDS } from '../document-kind';
import type { DocumentKind } from '../document-kind';
import type { Message, Tab } from '../settings';
import { structureSummary } from '../verification';
import type { RecordedChange } from '../changelog-types';
import type { TextSelection, OperationRequest } from '../operation-types';
import type { Draft as StoredDraft, Workspace, WorkspaceDocument, OpenDocument, SearchHit, DocumentDiff } from '../workspace-types';

const NONE: WorkspaceDocument[] = [];
const normalized = (text: string) => text.replace(/\r\n/g, '\n');
const draftKey = (id: string) => `document-draft-${id}`;
type Draft = { content: string; expectedHash: string };
/** Files opened lately, newest first, and where the caret was in the newest: the app starts again from there. */
const RECENT = 'pm-recent', CARET = 'pm-caret';
/** Folders listed in Compare, in the order they were opened. */
const FOLDERS = 'pm-folders';
const recent = () => { const list = stored<unknown>(RECENT, []); return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []; };
export default function DocumentWorkspace({ tab }: { tab: Tab }) {
  const { L, say, when, n, adv, files, lang, area, split } = useUi();
  const [recorded, setRecorded] = useState<RecordedChange | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [active, setActive] = useState('');
  const [root, setRoot] = useState('');
  /** Every folder read in this session. Write, Versions and Changelog work in the active one; Compare can use them all. */
  const [loaded, setLoaded] = useState<Record<string, WorkspaceDocument[]>>({}), [shown, setShown] = useState<string[]>([]), [big, setBig] = useState(false);
  const documents = loaded[active] || NONE, everything = useMemo(() => Object.values(loaded).flat(), [loaded]);
  const list = usePopout<HTMLElement>(big, () => setBig(false));
  const [filter, setFilter] = useState('');
  const [comparison, setComparison] = useState(emptyComparison);
  const [opened, setOpened] = useState<OpenDocument | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<Message>('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState<Message>('');
  const [busy, setBusy] = useState(false);
  const [oldId, setOldId] = useState(''), [newId, setNewId] = useState('');
  const [diff, setDiff] = useState<DocumentDiff | null>(null);
  const [snapshot, setSnapshot] = useState<{ id: string; content: string } | null>(null);
  const [pendingSelection, setPendingSelection] = useState<TextSelection | null>(null);
  const [operationDiff, setOperationDiff] = useState<OperationRequest['diff']>();
  useEffect(() => { setPendingSelection(null); }, [active]);
  function capture(area: HTMLTextAreaElement, source: TextSelection['source'], hash: string) {
    if (!opened || area.selectionEnd <= area.selectionStart) return;
    setPendingSelection({ documentId: opened.document.id, source, contentHash: hash, range: { start: area.selectionStart, end: area.selectionEnd }, selectedText: area.value.slice(area.selectionStart, area.selectionEnd) });
  }
  const [unsaved, setUnsaved] = useState<Set<string>>(new Set()), [recovery, setRecovery] = useState(false), [exporting, setExporting] = useState(false), [history, setHistory] = useState(false), [fileName, setFileName] = useState('');
  /** The browser store takes every keystroke at once; the data folder on disk follows a moment later, in order. */
  const waiting = useRef<{ id: string; draft: Draft; timer: number } | null>(null), disk = useRef<Promise<boolean>>(Promise.resolve(true));
  const mark = (id: string, on: boolean) => setUnsaved(previous => { const next = new Set(previous); if (on) next.add(id); else next.delete(id); return next; });
  function flush() {
    const next = waiting.current; if (!next) return disk.current;
    window.clearTimeout(next.timer); waiting.current = null;
    return disk.current = disk.current.then(() => api(`/documents/${next.id}/draft`, next.draft, 'PUT')).then(() => true, () => { setNotice(['Chưa ghi được bản nháp vào thư mục dữ liệu. Bản nháp vẫn nằm trong app; hãy lưu file sớm.', 'The draft could not be written to the data folder. It is still in the app; save the file soon.']); waiting.current ||= { ...next, timer: 0 }; return false; });
  }
  /** Before another file takes the editor: the draft must be stored in the browser or on disk. */
  async function settle() {
    if (!await flush() && opened && dirty && localStorage.getItem(draftKey(opened.document.id)) === null) throw new UiError(['Chưa cất được bản nháp ở đâu cả nên app chưa rời file này. Hãy lưu file hoặc sao chép nội dung trước.', 'The draft could not be stored anywhere, so the app has not left this file. Save the file or copy its text first.']);
  }
  function forget(id: string) {
    if (waiting.current?.id === id) { window.clearTimeout(waiting.current.timer); waiting.current = null; }
    localStorage.removeItem(draftKey(id)); mark(id, false);
    return disk.current = disk.current.then(() => api(`/documents/${id}/draft`, {}, 'DELETE')).then(() => true, () => true);
  }
  const editor = useRef<HTMLTextAreaElement>(null);
  const dirty = !!opened && !!draft && draft.content !== normalized(opened.content);
  const external = opened && documents.find(d => d.id === opened.document.id)?.currentHash !== opened.hash;

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { setError(toMessage(e)); }
    finally { setBusy(false); }
  }
  async function read(id: string, activate: boolean) {
    const data = await api<{ documents: WorkspaceDocument[]; errors: string[] }>(`/workspaces/${id}/scan`, { activate });
    setLoaded(previous => ({ ...previous, [id]: data.documents }));
    return data;
  }
  async function scan(id: string, report = setWarnings as (errors: string[]) => void) { const data = await read(id, true); setWarnings(data.errors); report(data.errors); return data.documents; }
  /** Reads folders for Compare without touching the one being written in. One that cannot be read does not stop the others. */
  async function readAll(ids: string[], known = workspaces, earlier: string[] = []) {
    const results = await Promise.allSettled(ids.map(id => read(id, false)));
    setWarnings([...earlier, ...results.flatMap((r, i) => r.status === 'fulfilled' ? r.value.errors : [`${known.find(w => w.id === ids[i])?.rootPath || ids[i]}: ${(r.reason as Error).message}`])]);
    return results.flatMap(r => r.status === 'fulfilled' ? r.value.documents : []);
  }
  const patchDocument = (doc: WorkspaceDocument) => setLoaded(previous => ({ ...previous, [doc.workspaceId]: (previous[doc.workspaceId] || []).map(d => d.id === doc.id ? doc : d) }));
  const show = (...ids: string[]) => setShown(previous => { const next = [...new Set([...previous, ...ids])]; keep(FOLDERS, next); return next; });
  const hide = (id: string) => setShown(previous => { const next = previous.filter(other => other !== id); keep(FOLDERS, next); return next; });
  const folder = (id: string) => { const root = workspaces.find(w => w.id === id)?.rootPath || ''; return root.split(/[\\/]/).filter(Boolean).at(-1) || root; };
  /** A folder just opened: list its drafts, and return to the file that was open last if it lives here. */
  async function enter(id: string, report?: (errors: string[]) => void) {
    const list = await scan(id, report), drafts = await api<StoredDraft[]>(`/workspaces/${id}/drafts`);
    setUnsaved(new Set([...drafts.map(d => d.documentId), ...list.map(d => d.id).filter(doc => localStorage.getItem(draftKey(doc)) !== null)]));
    return resumable(list)[0];
  }
  const resumable = (list: WorkspaceDocument[]) => recent().flatMap(id => list.find(d => d.id === id && !d.missing) || []);
  useEffect(() => {
    void perform(async () => {
      const data = await api<{ workspaces: Workspace[]; activeWorkspaceId?: string }>('/workspaces');
      setWorkspaces(data.workspaces);
      const saved = stored<unknown>(FOLDERS, null), open = (Array.isArray(saved) ? saved : [data.activeWorkspaceId]).filter(id => data.workspaces.some(w => w.id === id)) as string[];
      // First of all, so a folder that is away right now does not cost the list of the others.
      setShown(open); let earlier: string[] = [];
      if (data.activeWorkspaceId) try {
        setActive(data.activeWorkspaceId); const last = await enter(data.activeWorkspaceId, errors => { earlier = errors; }), caret = stored<{ id?: string; at?: number }>(CARET, {});
        if (last && last.id === recent()[0]) await load(last.id, undefined, caret.id === last.id && Number.isInteger(caret.at) ? caret.at : undefined);
      } catch (e) { setError(toMessage(e)); }
      const others = open.filter(id => id !== data.activeWorkspaceId);
      if (others.length) await readAll(others, data.workspaces, earlier);
    });
  }, []);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  function goLine(line: number, text: string, focus = true) {
    requestAnimationFrame(() => {
      const area = editor.current;
      if (!area || !area.offsetWidth) return;
      const lines = normalized(text).split('\n');
      const offset = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0);
      if (focus) { area.focus(); area.setSelectionRange(offset, offset + (lines[line - 1]?.length || 0)); } else area.setSelectionRange(offset, offset);
      // Long lines wrap, so the line number does not give the height: measure the text above in a copy with the same wrapping.
      const copy = area.cloneNode() as HTMLTextAreaElement;
      copy.style.cssText = 'position:absolute;visibility:hidden;height:0;min-height:0'; copy.removeAttribute('aria-label'); copy.style.width = `${area.offsetWidth}px`;
      copy.value = area.value.slice(0, offset); area.after(copy);
      area.scrollTop = copy.scrollHeight - area.clientHeight / 2; copy.remove();
    });
  }
  async function openDocument(id: string, line?: number) {
    if (line) setSettings({ tab: 'edit' });
    await perform(() => load(id, line));
  }
  async function load(id: string, line?: number, caret?: number) {
    await settle();
    const data = await api<OpenDocument>(`/documents/${id}`), saved = localStorage.getItem(draftKey(id));
    // The browser copy is the newer one. The copy on disk covers a store that was cleared, full or damaged.
    let restored: Draft | null = null, damaged = false;
    if (saved) {
      try { const value = JSON.parse(saved); if (typeof value.content === 'string' && typeof value.expectedHash === 'string') restored = value; } catch { /* Handled below. */ }
      damaged = !restored;
    }
    if (!restored) { const onDisk = await api<StoredDraft | null>(`/documents/${id}/draft`); if (onDisk) restored = { content: onDisk.content, expectedHash: onDisk.expectedHash }; }
    if (damaged && !restored) throw new UiError(['Draft không hợp lệ; chưa ghi đè dữ liệu.', 'The stored draft is not valid; nothing was overwritten.']);
    // A draft that says the same as the file is finished work, not a draft.
    if (restored && restored.content === normalized(data.content)) { restored = null; void forget(id); }
    setOpened(data); setDraft(restored || { content: normalized(data.content), expectedHash: data.hash }); setRecovery(false); setExporting(false); mark(id, !!restored);
    setOldId(data.revisions.at(-2)?.id || data.revisions[0]?.id || '');
    setNewId(data.revisions.at(-1)?.id || ''); setDiff(null); setSnapshot(null);
    patchDocument(data.document);
    keep(RECENT, [id, ...recent().filter(other => other !== id)].slice(0, 30));
    if (data.document.kind) setSettings({ area: data.document.kind });
    setNotice(restored ? (restored.expectedHash !== data.hash ? ['Đã phục hồi draft; file trên đĩa đã thay đổi. Lưu sẽ bị chặn để tránh ghi đè.', 'Your draft was restored, but the file on disk has changed. Saving is blocked so nothing is overwritten.'] : ['Đã phục hồi draft chưa lưu.', 'Your unsaved draft was restored.']) : '');
    const shown = restored?.content ?? normalized(data.content);
    if (line) goLine(line, shown); else if (caret) goLine(shown.slice(0, caret).split('\n').length, shown, false);
  }
  // Plugins with file.read see the open file through the bridge; draft.write goes through the same path as typing.
  const writer = useRef(changeContent); writer.current = changeContent;
  useEffect(() => setPluginContext({ file: opened && draft ? { path: opened.document.relativePath, kind: opened.document.kind || area, text: draft.content, saved: !dirty, write: text => writer.current(text) } : undefined }), [opened?.document.id, draft?.content, dirty]);
  const panels = usePlugins().plugins.filter(p => live(p, 'panel'));
  function changeContent(content: string) {
    if (!opened || !draft) return;
    const next = { ...draft, content };
    setDraft(next);
    const { id } = opened.document;
    if (content === normalized(opened.content) && draft.expectedHash === opened.hash) { void forget(id); return; }
    // An outdated browser copy would win over the disk copy when the file is opened again, so a failed write removes it.
    if (!keep(draftKey(id), next)) localStorage.removeItem(draftKey(id));
    mark(id, true);
    if (waiting.current) window.clearTimeout(waiting.current.timer);
    waiting.current = { id, draft: next, timer: window.setTimeout(() => void flush(), 800) };
  }
  function close() { void flush(); setOpened(null); setDraft(null); setDiff(null); setSnapshot(null); setRecovery(false); }
  /** The tools stay the same in every area; the list, the side panel and the file you were in change with it. */
  function pickArea(next: DocumentKind) {
    setSettings({ area: next, tab: 'edit' });
    if (opened && (!opened.document.kind || opened.document.kind === next)) return;
    const last = resumable(documents).find(d => d.kind === next);
    if (last) void openDocument(last.id); else void perform(async () => { await settle(); close(); });
  }
  async function createFile() {
    const name = fileName.trim(), relativePath = /\.[a-z]+$/i.test(name) ? name : `${name}.md`;
    const made = await api<WorkspaceDocument>(`/workspaces/${active}/files`, { relativePath, kind: area });
    setFileName(''); await scan(active); await load(made.id); setSettings({ tab: 'edit' });
  }
  async function selectWorkspace(id: string) {
    await perform(async () => {
      await settle(); close(); await enter(id); setActive(id); show(id); setHits([]); setSearched(false); setFilter('');
    });
  }
  /** From Compare, a further folder is only listed there; anywhere else it becomes the folder you work in. */
  async function registerWorkspace(rootPath: string) {
    const activate = tab !== 'diff' || !active; if (activate) await settle();
    const w = await api<Workspace>('/workspaces', { rootPath, activate });
    setWorkspaces(prev => [w, ...prev.filter(p => p.id !== w.id)]); setRoot(''); show(w.id);
    if (!activate) { await read(w.id, false).then(data => setWarnings(data.errors)); return; }
    setActive(w.id); close(); setHits([]); setSearched(false); setFilter(''); await enter(w.id);
  }
  const off = (...tabs: Tab[]) => !tabs.includes(tab);
  const here = documents.filter(d => !d.kind || d.kind === area), elsewhere = documents.filter(d => !here.includes(d));
  const named = (list: WorkspaceDocument[]) => list.filter(d => d.relativePath.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  const showFiles = tab === 'edit' ? files || !opened : tab !== 'ver' || history, empty = <p className="box pad">{!active ? L('Chọn thư mục chứa file .txt, .md, .mdc, .yaml hoặc .yml. Không cần API key.', 'Choose a folder with .txt, .md, .mdc, .yaml or .yml files. No API key is needed.') : here.length ? L('Chọn một file trong danh sách để bắt đầu.', 'Choose a file from the list to start.')
    : L('Khu này chưa có file. Tạo file mới, hoặc mở một file ở “Khu khác” rồi đổi khu cho nó.', 'This area has no files yet. Create one, or open a file under “Other areas” and move it here.')}</p>;
  const revisionOptions = opened?.revisions.map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {when(r.observedAt)}{adv ? ` · ${r.id.slice(0, 8)}` : ''}</option>);
  const choose = window.promptManagerDesktop && <button type="button" disabled={busy} onClick={() => void perform(async () => {
    const selected = await window.promptManagerDesktop!.chooseWorkspace(); if (selected) await registerWorkspace(selected);
  })}>{L('Mở workspace…', 'Open folder…')}</button>;
  const addForm = <form onSubmit={e => { e.preventDefault(); void perform(() => registerWorkspace(root)); }}>
    <input aria-label={L('Đường dẫn workspace', 'Folder path')} placeholder={L('Dán đường dẫn thư mục', 'Paste a folder path')} value={root} onChange={e => setRoot(e.target.value)} />
    <button disabled={busy || !root.trim()}>{L('Đăng ký thư mục', 'Add folder')}</button>
  </form>;
  const nameFilter = <input aria-label={L('Lọc tên/đường dẫn', 'Filter name or path')} placeholder={L('Lọc theo tên', 'Filter by name')} value={filter} onChange={e => { setFilter(e.target.value); setSearched(false); }} />;
  const rescan = (ids: string[]) => void perform(async () => { await readAll(ids); setNotice(['Đã quét lại file trên đĩa.', 'Files on disk were scanned again.']); });
  const folders = <>
        <label><span>{L('Thư mục', 'Folder')}</span><select aria-label={L('Workspace đã đăng ký', 'Registered folder')} title={workspaces.find(w => w.id === active)?.rootPath} value={active} disabled={busy} onChange={e => void selectWorkspace(e.target.value)}>
          <option value="" disabled>{L('Chọn thư mục', 'Choose a folder')}</option>
          {workspaces.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}
        </select></label>
        <div className="row">
          {choose}
          <button disabled={busy || !active} onClick={() => rescan([active])}>{L('Quét lại', 'Rescan')}</button>
        </div>
        <details key={active ? 'more' : 'first'} open={!active}><summary>{L('Thêm thư mục', 'Add a folder')}</summary>{addForm}</details>
        {!!active && <form className="inline" onSubmit={e => { e.preventDefault(); void perform(createFile); }}>
          <input aria-label={L('Tên file mới', 'New file name')} placeholder={area === 'agents' ? 'AGENTS.md' : L('Tên file mới', 'New file name')} value={fileName} onChange={e => setFileName(e.target.value)} />
          <button disabled={busy || !fileName.trim()}>{L('Tạo file', 'Create file')}</button>
        </form>}</>;
  const unopened = workspaces.filter(w => !shown.includes(w.id));
  /** Compare: every open folder in one list. Opening or closing one leaves the two sides and the result alone. */
  const compareFiles = <>
    <div className="line-up">{nameFilter}
      <button className="icon" disabled={busy || !shown.length} aria-label={L('Quét lại', 'Rescan')} title={L('Quét lại', 'Rescan')} onClick={() => rescan([...new Set([...shown, ...everything.filter(d => comparison.candidates.includes(d.id)).map(d => d.workspaceId)])])}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6" /></svg></button>
      <ExpandButton open={big} name={L('danh sách file', 'the file list')} toggle={() => setBig(!big)} /></div>
    {!!unopened.length && <select aria-label={L('Workspace đã đăng ký', 'Registered folder')} value="" disabled={busy} onChange={e => { const id = e.target.value; void perform(async () => { const data = await read(id, false); setWarnings(data.errors); show(id); }); }}>
      <option value="">{L('Mở lại thư mục', 'Reopen a folder')} ({n(unopened.length)})</option>
      {unopened.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}</select>}
    <details key={shown.join()}><summary>{L('Thêm thư mục', 'Add a folder')}</summary>{choose}{addForm}</details>
    <fieldset disabled={busy}>{shown.map(id => { const name = folder(id), docs = named(loaded[id] || NONE); return <details key={id} open className="folder" role="group" aria-label={name}>
      <summary title={workspaces.find(w => w.id === id)?.rootPath}><span>{name}</span> <small>{n(docs.length)} {L('file', docs.length === 1 ? 'file' : 'files')}</small>
        <button type="button" aria-label={`${L('Đóng thư mục', 'Close folder')} ${name}`} title={L('Đóng thư mục. File trên đĩa và cặp đang so không đổi.', 'Close the folder. Files on disk and the current pair stay as they are.')} onClick={e => { e.preventDefault(); hide(id); }}>×</button></summary>
      <FileTree documents={docs} open={() => {}} candidates={comparison.candidates} toggle={id => setComparison(previous => tick(previous, id))} sides={{ A: comparison.left.documentId, B: comparison.right.documentId }} /></details>; })}</fieldset></>;
  return <div id="document-workspace" hidden={off('home', 'edit', 'diff', 'audit', 'log', 'ver')}>
    {error && <div role="alert" className="note bad">{say(error)}</div>}
    {notice && <div role="status" className="note">{say(notice)}</div>}
    {!!warnings.length && <div role="alert" className="note">{warnings.map(say).join('\n')}</div>}
    {tab === 'home' && <Home documents={documents} unsaved={unsaved} pick={pickArea} open={id => { setSettings({ tab: 'edit' }); void openDocument(id); }}
      resume={[...new Set([...documents.filter(d => unsaved.has(d.id)), ...resumable(documents)])].slice(0, 6)}>
      <p>{L('File mới thuộc khu đang chọn', 'A new file belongs to the chosen area')}: <strong>{say(AREAS[area].name)}</strong></p>{folders}</Home>}
    <div style={{ '--top': split ? `${split}px` : 'clamp(190px, 37%, 420px)' } as React.CSSProperties} className={tab === 'diff' ? 'work pair' : showFiles && !off('edit', 'ver') ? 'work' : 'work alone'}>
      <aside ref={list} hidden={!showFiles || off('edit', 'diff', 'ver')} className="box files" aria-label={L('Danh sách file', 'File list')}>
        {tab === 'diff' ? compareFiles : <>{tab !== 'home' && folders}
        <hr />
        {nameFilter}
        <form className="inline" onSubmit={e => { e.preventDefault(); void perform(async () => {
          const data = await api<{ hits: SearchHit[]; errors: string[] }>(`/workspaces/${active}/search?q=${encodeURIComponent(query)}`);
          setHits(data.hits); setWarnings(data.errors); setSearched(true);
          await scan(active);
        }); }}>
          <input aria-label={L('Tìm nội dung', 'Search text')} value={query} onChange={e => { setQuery(e.target.value); setSearched(false); }} placeholder={L('Tìm trong nội dung', 'Search inside files')} />
          <button disabled={busy || !active}>{L('Tìm', 'Search')}</button>
        </form>
        {searched ? <div className="hits"><p>{n(hits.length)} {L('kết quả', 'results')}</p><button onClick={() => setSearched(false)}>{L('Về danh sách file', 'Back to the file list')}</button>
          {hits.map(hit => <button className="hit" key={`${hit.document.id}:${hit.line}`} disabled={busy}
            onClick={() => void openDocument(hit.document.id, hit.line)}>{hit.document.relativePath}:{hit.line}<small>{hit.preview}</small></button>)}
        </div> : <fieldset disabled={busy}><FileTree documents={named(here)}
          selected={opened?.document.id} open={id => void openDocument(id)} candidates={[]} />
          {!!elsewhere.length && <details key={filter ? 'found' : 'all'} open={!!filter}><summary>{L('Khu khác', 'Other areas')} ({n(named(elsewhere).length)})</summary><FileTree documents={named(elsewhere)} selected={opened?.document.id} open={id => void openDocument(id)} candidates={[]} /></details>}</fieldset>}</>}
      </aside>
      <div hidden={off('edit')} className="write">
        {!opened || !draft ? empty : <div className="stack">
          <div className="head bare">
            <button className="icon" aria-pressed={!files} aria-label={files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')} title={files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')} onClick={() => setSettings({ files: !files })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM10 5v14" /></svg></button>
            <h2>{opened.document.relativePath}</h2>
            <span className={`tag ${dirty ? 'mark' : ''}`}>{dirty ? L('chưa lưu', 'unsaved') : L('đã lưu', 'saved')}</span>
            {adv && <small>UTF-8{opened.bom ? ' BOM' : ''} · {opened.lineEnding}</small>}
            <select aria-label={L('Khu của file', 'Area of this file')} disabled={busy} value={opened.document.kindBasis === 'set' ? opened.document.kind! : ''} onChange={e => void perform(async () => {
              const document = await api<WorkspaceDocument>(`/documents/${opened.document.id}`, { kind: e.target.value || null }, 'PATCH');
              setOpened(previous => previous && { ...previous, document }); patchDocument(document); if (document.kind) setSettings({ area: document.kind });
            })}>
              <option value="">{opened.document.kindBasis === 'set' ? L('Để app tự đoán', 'Let the app guess') : `${opened.document.kind ? say(AREAS[opened.document.kind].name) : L('Chưa rõ khu', 'Area unclear')} (${L('tự đoán', 'guessed')})`}</option>
              {KINDS.map(k => <option key={k} value={k}>{say(AREAS[k].name)}</option>)}</select>
            {(adv || dirty || external) && <button disabled={busy} onClick={() => void openDocument(opened.document.id)}>{L('Mở lại file', 'Reopen file')}</button>}
            {dirty && <button disabled={busy} onClick={() => { if (window.confirm(L('Bỏ draft và nạp nội dung hiện tại trên đĩa? Bản nháp này vẫn nằm trong Bản khôi phục thêm 7 ngày.', 'Discard your draft and load the text on disk? The draft stays among the recovery copies for 7 days.'))) {
              const { id } = opened.document; void perform(async () => {
                if (!await flush()) throw new UiError(['Chưa ghi được bản khôi phục nên chưa bỏ bản nháp.', 'The recovery copy could not be written, so the draft was not discarded.']);
                await forget(id); await load(id);
              });
            } }}>{L('Bỏ draft / nạp lại', 'Discard draft')}</button>}
            <button aria-pressed={recovery} onClick={() => { void flush().then(() => setRecovery(!recovery)); }}>{L('Bản khôi phục', 'Recovery copies')}</button>
            {(opened.document.kind || area) !== 'prompt' && <button aria-pressed={exporting} onClick={() => setExporting(!exporting)}>{L('Xuất…', 'Export…')}</button>}
            <button className="go" disabled={busy} onClick={() => void perform(async () => {
              await flush();
              const data = await api<OpenDocument>(`/documents/${opened.document.id}`, draft, 'PUT');
              if (waiting.current?.id === opened.document.id) waiting.current = null;
              localStorage.removeItem(draftKey(opened.document.id)); mark(opened.document.id, false);
              setOpened(data); setDraft({ content: normalized(data.content), expectedHash: data.hash });
              patchDocument(data.document);
              setOldId(data.revisions.at(-2)?.id || data.revisions[0].id); setNewId(data.revisions.at(-1)!.id); setDiff(null);
              setNotice(['Đã lưu file và xác nhận revision.', 'File saved and its revision confirmed.']);
            })}>{L('Lưu file', 'Save file')}</button>
          </div>
          {external && <p className="note">{L('File trên đĩa khác bản đang mở; lưu sẽ kiểm tra xung đột.', 'The file on disk differs from the one you opened; saving will check for a conflict.')}</p>}
          {opened.lineEnding === 'mixed' && <p className="note">{L('Line ending hỗn hợp: có thể đọc, từ chối lưu thay đổi để tránh chuyển đổi âm thầm.', 'Mixed line endings: the file can be read, but changes will not be saved, to avoid a silent conversion.')}</p>}
          {opened.parsed.error && <p role="alert" className="note">{L('YAML không hợp lệ; vẫn sửa và so sánh được.', 'The YAML is not valid; you can still edit and compare.')} {opened.parsed.error}</p>}
          {recovery && <RecoveryPanel documentId={opened.document.id} text={draft.content} disabled={busy} restore={copy => perform(async () => {
            if (!await flush()) throw new UiError(['Chưa ghi được bản khôi phục nên chưa thay bản nháp.', 'The recovery copy could not be written, so the draft was not replaced.']);
            const restored = await api<StoredDraft>(`/documents/${opened.document.id}/draft/restore`, { recoveryId: copy.id, previous: draft });
            changeContent(restored.content); setRecovery(false);
            setNotice(['Đã đưa bản khôi phục vào bản nháp. File trên đĩa chưa đổi.', 'The recovery copy is now your draft. The file on disk has not changed.']);
          })} />}
          {exporting && (opened.document.kind || area) !== 'prompt' && <ExportPanel key={opened.document.id} documentId={opened.document.id} relativePath={opened.document.relativePath} text={normalized(opened.content)} dirty={dirty}
            workspaceRoot={workspaces.find(w => w.id === active)?.rootPath} exported={folder => { if (folder === workspaces.find(w => w.id === active)?.rootPath) void scan(active); }} />}
          <div className="two">
            <div className="box editor">
              <textarea ref={editor} aria-label={L('Nội dung tài liệu', 'Document text')} spellCheck={false} disabled={busy} value={draft.content}
                onSelect={e => { keep(CARET, { id: opened.document.id, at: e.currentTarget.selectionStart }); if (!dirty && !external) capture(e.currentTarget, { kind: 'current', documentId: opened.document.id }, opened.hash); else setPendingSelection(null); }} onChange={e => changeContent(e.target.value)} />
              <div className="foot row"><small>{dirty ? L('Lưu trước rồi mới kiểm tra được một đoạn.', 'Save first to check a passage.') : L('Bôi đen một đoạn để kiểm tra riêng.', 'Select a passage to check it alone.')}</small>
                <button disabled={dirty || !pendingSelection} onClick={() => setSettings({ tab: 'audit' })}>{L('Đưa sang Kiểm tra', 'Take to Audit')}</button></div>
            </div>
            <SidePane key={opened.document.id} documentId={opened.document.id} path={opened.document.relativePath} value={draft.content} kind={opened.document.kind || area} goLine={line => goLine(line, draft.content)} />
          </div>
          {panels.map(p => <PluginFrame key={p.manifest.id} plugin={p} point="panel" />)}
          {adv && <p data-testid="structure-check" className="tech">{L('Kiểm tra cấu trúc bản đã lưu:', 'Structure check of the saved file:')} {structureSummary(opened.stats, lang)}</p>}
        </div>}
      </div>
      <div hidden={off('diff')} className="cells"><ComparisonPanel workspaceId={active} created={async (folder, id) => { if (folder === active) await scan(folder); else await selectWorkspace(folder); await load(id); setSettings({ tab: 'edit' }); }} onRecorded={setRecorded} onFact={setOperationDiff} selection={comparison} setSelection={setComparison} documents={everything} folder={folder}
        load={async ids => { const known = workspaces.map(w => w.id), needed = ids.filter(id => known.includes(id)); const fresh = await readAll(needed.filter(id => !loaded[id])); show(...needed); return [...everything, ...fresh]; }}
        openLog={id => { if (id !== active) void selectWorkspace(id); setSettings({ tab: 'log' }); }}
        onLoaded={result => { for (const source of [result.left, result.right]) { const doc = source.kind === 'current' && everything.find(d => d.id === source.documentId); if (doc) patchDocument({ ...doc, currentHash: source.contentHash, relativePath: source.relativePath, missing: 0 }); } }} /></div>
      <div hidden={off('ver')} className="stack">
        <div className="seg" role="group" aria-label={L('Loại phiên bản', 'Kind of versions')}><button aria-pressed={!history} onClick={() => setHistory(false)}>{L('Cây phiên bản', 'Version tree')}</button>
          <button aria-pressed={history} onClick={() => setHistory(true)}>{L('Lịch sử lưu của file', 'Save history of a file')}</button></div>
        <div hidden={history}><VersionPanel visible={tab === 'ver' && !history} workspaceId={active} documents={documents} opened={opened?.document.id} /></div>
        {history && (!opened ? empty : <section aria-label={L('Lịch sử revision', 'Revision history')} className="stack">
          <div className="box pad">
            <h2>{opened.document.relativePath}</h2>
            <p>{n(opened.revisions.length)} {L('bản đã lưu', opened.revisions.length === 1 ? 'saved revision' : 'saved revisions')}</p>
            <div className="row">
              <label>{L('Bản cũ', 'Old')}<select aria-label={L('Revision cũ', 'Old revision')} value={oldId} onChange={e => { setOldId(e.target.value); setDiff(null); }}>{revisionOptions}</select></label>
              <label>{L('Bản mới', 'New')}<select aria-label={L('Revision mới', 'New revision')} value={newId} onChange={e => { setNewId(e.target.value); setDiff(null); }}>{revisionOptions}</select></label>
            </div>
            <div className="row">
              <button className="go" disabled={busy || !oldId || !newId} onClick={() => void perform(async () => setDiff(await api<DocumentDiff>(`/diff?old=${oldId}&new=${newId}`)))}>{L('So sánh', 'Compare')}</button>
              <button disabled={busy || !oldId} onClick={() => void perform(async () => {
                const data = await api<{ content: string }>(`/revisions/${oldId}`); setSnapshot({ id: oldId, content: data.content });
              })}>{L('Đọc snapshot cũ', 'Read the old revision')}</button>
            </div>
          </div>
          {diff && <div className="box"><PhysicalDiff diff={diff} /></div>}
          {snapshot && <div className="box"><details open><summary>{L('Nội dung bản cũ', 'Text of the old revision')}{adv ? ` · ${snapshot.id}` : ''}</summary><pre data-testid="snapshot-content">{snapshot.content}</pre></details>
            {adv && <details><summary>{L('Chọn đoạn trong snapshot', 'Select a passage in this revision')}</summary><textarea aria-label={L('Nội dung snapshot', 'Revision text')} readOnly value={normalized(snapshot.content)} onSelect={e => capture(e.currentTarget, { kind: 'revision', revisionId: snapshot.id }, opened.revisions.find(r => r.id === snapshot.id)!.contentHash)} />
              <div className="foot row"><button disabled={pendingSelection?.source.kind !== 'revision'} onClick={() => setSettings({ tab: 'audit' })}>{L('Đưa sang Kiểm tra', 'Take to Audit')}</button></div></details>}</div>}
        </section>)}
      </div>
      <div hidden={off('log')}><ChangelogPanel key={active} visible={tab === 'log'} workspaceId={active} documents={documents} recorded={recorded} /></div>
      <div hidden={off('audit')}><OperationPanel visible={tab === 'audit'} workspaceId={active} pending={pendingSelection} diff={operationDiff} documents={documents} opened={opened} draft={draft?.content} apply={text => { changeContent(text); setSettings({ tab: 'edit' }); }}
        created={async id => { await scan(active); await load(id); setSettings({ tab: 'edit' }); }} /></div>
    </div>
  </div>;
}
