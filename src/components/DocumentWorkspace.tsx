import React, { useEffect, useRef, useState } from 'react';
import OperationPanel from './OperationPanel';
import ChangelogPanel from './ChangelogPanel';
import Home from './Home';
import RecoveryPanel from './RecoveryPanel';
import SidePane from './PromptTools';
import VersionPanel from './VersionPanel';
import { PhysicalDiff } from './PhysicalDiff';
import { api } from '../api';
import { AREAS, UiError, setSettings, toMessage, useUi } from '../settings';
import { KINDS } from '../document-kind';
import type { DocumentKind } from '../document-kind';
import type { Message, Tab } from '../settings';
import { structureSummary } from '../verification';
import type { RecordedChange } from '../changelog-types';
import type { TextSelection, OperationRequest } from '../operation-types';
import type { Draft as StoredDraft, Workspace, WorkspaceDocument, OpenDocument, SearchHit, DocumentDiff, Revision, ComparisonSource, DocumentComparison } from '../workspace-types';

const normalized = (text: string) => text.replace(/\r\n/g, '\n');
const draftKey = (id: string) => `document-draft-${id}`;
type Draft = { content: string; expectedHash: string };
/** Files opened lately, newest first, and where the caret was in the newest: the app starts again from there. */
const RECENT = 'pm-recent', CARET = 'pm-caret';
function stored<T>(key: string, fallback: T): T { try { return JSON.parse(localStorage.getItem(key)!) ?? fallback; } catch { return fallback; } }
function keep(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
const recent = () => { const list = stored<unknown>(RECENT, []); return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : []; };
/** Without a document, the side is the pasted text. */
type ComparisonSide = { documentId: string; revisionId: string; text: string };
type ComparisonSelection = { candidates: string[]; left: ComparisonSide; right: ComparisonSide };
const emptySide = (): ComparisonSide => ({ documentId: '', revisionId: '', text: '' });
const emptyComparison = (): ComparisonSelection => ({ candidates: [], left: emptySide(), right: emptySide() });
/** Files belong to one folder; pasted text does not, so it survives a change of folder. */
const withoutFiles = (c: ComparisonSelection): ComparisonSelection => ({ candidates: [], left: { ...emptySide(), text: c.left.text }, right: { ...emptySide(), text: c.right.text } });

/** Rows open a file; with a toggle they pick files for a comparison instead. */
function FileTree({ documents, selected, open, candidates, toggle, prefix = '' }: {
  documents: WorkspaceDocument[]; selected?: string; open: (id: string) => void; prefix?: string;
  candidates: string[]; toggle?: (id: string) => void;
}) {
  const { L } = useUi();
  const groups = new Map<string, WorkspaceDocument[]>();
  for (const doc of documents) {
    const rest = doc.relativePath.replace(/\\/g, '/').slice(prefix.length);
    const name = rest.split('/')[0];
    groups.set(name, [...(groups.get(name) || []), doc]);
  }
  return <ul className="tree">{[...groups].map(([name, docs]) => {
    const doc = docs[0], nested = doc.relativePath.replace(/\\/g, '/') !== prefix + name;
    if (nested) return <li key={name}><details open><summary>{name}/</summary>
      <FileTree documents={docs} prefix={`${prefix}${name}/`} selected={selected} open={open} candidates={candidates} toggle={toggle} /></details></li>;
    const label = <><span>{name}</span> <small>{doc.missing ? L('(đã xóa)', '(deleted)') : doc.type}</small>
      {doc.structure?.error && <small className="warn">{L('Lỗi parse/encoding', 'Parse or encoding error')}</small>}</>;
    return <li key={name}>{toggle
      ? <label title={doc.relativePath} className={doc.missing ? 'gone' : ''}><input type="checkbox" aria-label={`${L('Chọn so sánh', 'Compare')} ${doc.relativePath}`} checked={candidates.includes(doc.id)} onChange={() => toggle(doc.id)} /><span>{label}</span></label>
      : <button disabled={!!doc.missing} title={doc.relativePath} className={doc.missing ? 'gone' : ''} aria-current={selected === doc.id ? 'true' : undefined} onClick={() => open(doc.id)}>{label}</button>}</li>;
  })}</ul>;
}

function ComparisonPanel({ selection, setSelection, documents, onLoaded, onFact, workspaceId, onRecorded }: {
  workspaceId: string; onRecorded: (change: RecordedChange) => void;
  selection: ComparisonSelection; setSelection: React.Dispatch<React.SetStateAction<ComparisonSelection>>;
  documents: WorkspaceDocument[]; onLoaded: (result: DocumentComparison) => void; onFact: (diff?: OperationRequest['diff']) => void;
}) {
  const { L, say, when, adv } = useUi();
  const [recorded, setRecorded] = useState(false);
  const [histories, setHistories] = useState<Record<string, Revision[]>>({});
  const [result, setResult] = useState<DocumentComparison | null>(null);
  const [error, setError] = useState<Message>('');
  const [stale, setStale] = useState(false);
  const [comparing, setComparing] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    onFact(undefined); generation.current++; setResult(null); setError(''); setStale(false); setComparing(false); setRecorded(false);
  }, [selection.left, selection.right]);
  useEffect(() => {
    generation.current++; setComparing(false);
  }, [documents]);
  useEffect(() => {
    if (result && [result.left, result.right].some(source => {
      if (source.kind !== 'current') return false;
      const doc = documents.find(d => d.id === source.documentId);
      return !doc || !!doc.missing || doc.currentHash !== source.contentHash || doc.relativePath !== source.relativePath;
    })) { setStale(true); setResult(null); onFact(undefined); }
  }, [documents, result]);
  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set([selection.left.documentId, selection.right.documentId].filter(Boolean))];
    void Promise.all(ids.map(async id => [id, await api<Revision[]>(`/documents/${id}/revisions`)] as const))
      .then(entries => { if (!cancelled) setHistories(Object.fromEntries(entries)); })
      .catch(e => { if (!cancelled) setError(toMessage(e)); });
    return () => { cancelled = true; };
  }, [selection.left.documentId, selection.right.documentId, documents]);
  useEffect(() => () => { generation.current++; }, []);
  function changeSide(side: 'left' | 'right', value: ComparisonSide) {
    generation.current++;
    setSelection(previous => ({ ...previous, [side]: value }));
  }
  async function compare() {
    onFact(undefined);
    const token = ++generation.current;
    setComparing(true); setError(''); setResult(null); setStale(false); setRecorded(false);
    const source = (side: ComparisonSide): ComparisonSource => !side.documentId ? { kind: 'text', text: side.text } : side.revisionId
      ? { kind: 'revision', revisionId: side.revisionId } : { kind: 'current', documentId: side.documentId };
    try {
      const data = await api<DocumentComparison>('/diff', { left: source(selection.left), right: source(selection.right) });
      if (token !== generation.current) return;
      onLoaded(data); setResult(data);
    } catch (e) { if (token === generation.current) setError(toMessage(e)); }
    finally { if (token === generation.current) setComparing(false); }
  }
  const filled = (side: ComparisonSide) => !!side.documentId || !!side.text.trim(), ready = filled(selection.left) && filled(selection.right);
  const pasted = !!result && [result.left, result.right].some(s => s.kind === 'text');
  const source = (s: DocumentComparison['left']): ComparisonSource => s.kind === 'text' ? { kind: 'text', text: selection[s === result?.left ? 'left' : 'right'].text } : s.kind === 'current' ? { kind: 'current', documentId: s.documentId } : { kind: 'revision', revisionId: s.revisionId! };
  const record = (data: DocumentComparison) => {
    const token = generation.current; setComparing(true); setError('');
    void api<RecordedChange>('/changes', { workspaceId, left: source(data.left), right: source(data.right), leftHash: data.left.contentHash, rightHash: data.right.contentHash })
      .then(change => { if (token === generation.current) { onRecorded(change); setRecorded(true); } })
      .catch(e => { if (token === generation.current) setError(toMessage(e)); })
      .finally(() => { if (token === generation.current) setComparing(false); });
  };
  // The file list, the A/B picker and the diff are cells of one grid (.work.pair), so the picker's halves line up with the diff's columns.
  return <section aria-label={L('So sánh tài liệu', 'Compare documents')}>
    <div className="box sides">
      {(['left', 'right'] as const).map((side, index) => {
        const value = selection[side], label = index === 0 ? 'A' : 'B';
        return <div key={side} className="side">
          <b>{label}</b><select aria-label={`${L('Tài liệu', 'Document')} ${label}`} value={value.documentId}
            onChange={e => changeSide(side, { ...value, documentId: e.target.value, revisionId: '' })}>
            <option value="">{L('Văn bản dán ở khung dưới', 'Text pasted below')}</option>
            {documents.filter(d => selection.candidates.includes(d.id)).map(d => <option key={d.id} value={d.id}>{d.relativePath}{d.missing ? L(' (đã mất file)', ' (file missing)') : ''}</option>)}
          </select>
          {(adv || value.revisionId) && <select aria-label={`${L('Nguồn', 'Source')} ${label}`} disabled={!value.documentId} value={value.revisionId}
            onChange={e => changeSide(side, { ...value, revisionId: e.target.value })}>
            <option value="">{L('CURRENT · file trên đĩa', 'CURRENT · file on disk')}</option>
            {(histories[value.documentId] || []).map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {when(r.observedAt)} · {r.id.slice(0, 8)}</option>)}
          </select>}
        </div>;
      })}
      <div className="row">
        <button className="go" disabled={comparing || !ready} onClick={() => void compare()}>{comparing ? L('Đang so sánh…', 'Comparing…') : L('So sánh A/B', 'Compare A/B')}</button>
        <button disabled={!ready} onClick={() => {
          generation.current++; setSelection(previous => ({ ...previous, left: previous.right, right: previous.left }));
        }}>{L('Đổi A/B', 'Swap A/B')}</button>
      </div>
      <small>{L('Đã chọn', 'Selected')} {selection.candidates.length}. {L('File được đọc từ đĩa, không dùng bản nháp chưa lưu.', 'Files are read from disk, not from your unsaved draft.')}</small>
      {stale && <p role="status" className="note">{L('Nguồn CURRENT đã thay đổi hoặc mất file. Hãy so sánh lại để nạp dữ liệu mới.', 'The CURRENT source changed or its file is gone. Compare again to load the new data.')}</p>}
      {error && !result && <p role="alert" className="note bad">{say(error)}</p>}
    </div>
    {!result ? <div className="box result inputs">{(['left', 'right'] as const).map((side, index) => {
      const value = selection[side], label = index === 0 ? 'A' : 'B', file = documents.find(d => d.id === value.documentId);
      return <div key={side}><div className="name"><b>{label}</b> {file ? file.relativePath : L('Văn bản dán', 'Pasted text')}</div>
        {file ? <p>{L('Bấm So sánh A/B để xem thay đổi ở đây.', 'Press Compare A/B to see the changes here.')}</p>
          : <textarea aria-label={`${L('Văn bản dán', 'Pasted text')} ${label}`} spellCheck={false} value={value.text} onChange={e => changeSide(side, { ...value, text: e.target.value })}
            placeholder={L('Dán prompt từ bất cứ đâu vào đây, hoặc đánh dấu một file ở danh sách phía trên.', 'Paste a prompt from anywhere here, or tick a file in the list above.')} />}</div>;
    })}</div>
      : <div className="box result">
        {error && <p role="alert" className="note bad">{say(error)}</p>}
        <PhysicalDiff diff={result} onUse={adv ? () => setSettings({ tab: 'audit' }) : undefined}
          onFact={id => onFact({ left: source(result.left), right: source(result.right), leftHash: result.left.contentHash, rightHash: result.right.contentHash, factIds: [id] })}
          heads={[result.left, result.right].map((s, i) => <React.Fragment key={i}>
            <p>{s.kind === 'text' ? L('Văn bản dán', 'Pasted text') : s.relativePath}</p>
            {adv && <p className="tech" title={s.contentHash}>{s.kind === 'text' ? '' : `${s.kind === 'current' ? 'CURRENT' : `revision ${s.revisionId}`} · ${s.type} · `} SHA-256 {s.contentHash}</p>}
          </React.Fragment>) as [React.ReactNode, React.ReactNode]}
          actions={<>
            {recorded && <span role="status">{L('Đã ghi thay đổi.', 'Change recorded.')}</span>}
            {pasted ? <button onClick={() => { onFact(undefined); setResult(null); }}>{L('Sửa văn bản dán', 'Edit the pasted text')}</button>
              : <button disabled={comparing || !result.facts.length} onClick={() => record(result)}>{L('Ghi Change', 'Record change')}</button>}
            <button onClick={() => setSettings({ tab: 'log' })}>{L('Mở Nhật ký', 'Open Changelog')}</button>
          </>} />
      </div>}
  </section>;
}

export default function DocumentWorkspace({ tab }: { tab: Tab }) {
  const { L, say, when, n, adv, files, lang, area } = useUi();
  const [recorded, setRecorded] = useState<RecordedChange | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [active, setActive] = useState('');
  const [root, setRoot] = useState('');
  const [documents, setDocuments] = useState<WorkspaceDocument[]>([]);
  const [filter, setFilter] = useState('');
  const [comparison, setComparison] = useState<ComparisonSelection>(emptyComparison);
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
  useEffect(() => { setPendingSelection(null); setOperationDiff(undefined); setRecorded(null); }, [active]);
  function capture(area: HTMLTextAreaElement, source: TextSelection['source'], hash: string) {
    if (!opened || area.selectionEnd <= area.selectionStart) return;
    setPendingSelection({ documentId: opened.document.id, source, contentHash: hash, range: { start: area.selectionStart, end: area.selectionEnd }, selectedText: area.value.slice(area.selectionStart, area.selectionEnd) });
  }
  const [unsaved, setUnsaved] = useState<Set<string>>(new Set()), [recovery, setRecovery] = useState(false), [history, setHistory] = useState(false), [fileName, setFileName] = useState('');
  /** The browser store takes every keystroke at once; the data folder on disk follows a moment later, in order. */
  const waiting = useRef<{ id: string; draft: Draft; timer: number } | null>(null), disk = useRef<Promise<unknown>>(Promise.resolve());
  const mark = (id: string, on: boolean) => setUnsaved(previous => { const next = new Set(previous); if (on) next.add(id); else next.delete(id); return next; });
  function flush() {
    const next = waiting.current; if (!next) return disk.current;
    window.clearTimeout(next.timer); waiting.current = null;
    return disk.current = disk.current.then(() => api(`/documents/${next.id}/draft`, next.draft, 'PUT')).catch(() => setNotice(['Chưa ghi được bản nháp vào thư mục dữ liệu. Bản nháp vẫn nằm trong app; hãy lưu file sớm.', 'The draft could not be written to the data folder. It is still in the app; save the file soon.']));
  }
  function forget(id: string) {
    if (waiting.current?.id === id) { window.clearTimeout(waiting.current.timer); waiting.current = null; }
    localStorage.removeItem(draftKey(id)); mark(id, false);
    return disk.current = disk.current.then(() => api(`/documents/${id}/draft`, {}, 'DELETE')).catch(() => {});
  }
  const editor = useRef<HTMLTextAreaElement>(null);
  const dirty = !!opened && !!draft && draft.content !== normalized(opened.content);
  const external = opened && documents.find(d => d.id === opened.document.id)?.currentHash !== opened.hash;

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { setError(toMessage(e)); }
    finally { setBusy(false); }
  }
  async function scan(id: string) {
    const data = await api<{ documents: WorkspaceDocument[]; errors: string[] }>(`/workspaces/${id}/scan`, {});
    setDocuments(data.documents); setWarnings(data.errors);
    return data.documents;
  }
  /** A folder just opened: list its drafts, and return to the file that was open last if it lives here. */
  async function enter(id: string) {
    const list = await scan(id), drafts = await api<StoredDraft[]>(`/workspaces/${id}/drafts`);
    setUnsaved(new Set([...drafts.map(d => d.documentId), ...list.map(d => d.id).filter(doc => localStorage.getItem(draftKey(doc)) !== null)]));
    return resumable(list)[0];
  }
  const resumable = (list: WorkspaceDocument[]) => recent().flatMap(id => list.find(d => d.id === id && !d.missing) || []);
  useEffect(() => {
    void perform(async () => {
      const data = await api<{ workspaces: Workspace[]; activeWorkspaceId?: string }>('/workspaces');
      setWorkspaces(data.workspaces);
      if (data.activeWorkspaceId) {
        setActive(data.activeWorkspaceId); const last = await enter(data.activeWorkspaceId), caret = stored<{ id?: string; at?: number }>(CARET, {});
        if (last && last.id === recent()[0]) await load(last.id, undefined, caret.id === last.id && Number.isInteger(caret.at) ? caret.at : undefined);
      }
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
    await flush();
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
    setOpened(data); setDraft(restored || { content: normalized(data.content), expectedHash: data.hash }); setRecovery(false); mark(id, !!restored);
    setOldId(data.revisions.at(-2)?.id || data.revisions[0]?.id || '');
    setNewId(data.revisions.at(-1)?.id || ''); setDiff(null); setSnapshot(null);
    setDocuments(prev => prev.map(d => d.id === id ? data.document : d));
    keep(RECENT, [id, ...recent().filter(other => other !== id)].slice(0, 30));
    if (data.document.kind) setSettings({ area: data.document.kind });
    setNotice(restored ? (restored.expectedHash !== data.hash ? ['Đã phục hồi draft; file trên đĩa đã thay đổi. Lưu sẽ bị chặn để tránh ghi đè.', 'Your draft was restored, but the file on disk has changed. Saving is blocked so nothing is overwritten.'] : ['Đã phục hồi draft chưa lưu.', 'Your unsaved draft was restored.']) : '');
    const shown = restored?.content ?? normalized(data.content);
    if (line) goLine(line, shown); else if (caret) goLine(shown.slice(0, caret).split('\n').length, shown, false);
  }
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
    if (last) void openDocument(last.id); else close();
  }
  async function createFile() {
    const name = fileName.trim(), relativePath = /\.[a-z]+$/i.test(name) ? name : `${name}.md`;
    const made = await api<WorkspaceDocument>(`/workspaces/${active}/files`, { relativePath, kind: area });
    setFileName(''); await scan(active); await load(made.id); setSettings({ tab: 'edit' });
  }
  async function selectWorkspace(id: string) {
    await perform(async () => {
      close(); await enter(id); setActive(id); setHits([]); setSearched(false);
      setComparison(withoutFiles); setFilter('');
    });
  }
  async function registerWorkspace(rootPath: string) {
    const w = await api<Workspace>('/workspaces', { rootPath });
    setWorkspaces(prev => [w, ...prev.filter(p => p.id !== w.id)]); setActive(w.id);
    close(); setHits([]); setSearched(false);
    setComparison(withoutFiles); setFilter(''); await enter(w.id);
  }
  function toggleCandidate(id: string) {
    setComparison(previous => {
      if (previous.candidates.includes(id)) return {
        candidates: previous.candidates.filter(candidate => candidate !== id),
        left: previous.left.documentId === id ? { ...emptySide(), text: previous.left.text } : previous.left,
        right: previous.right.documentId === id ? { ...emptySide(), text: previous.right.text } : previous.right,
      };
      // A ticked file goes to the first side that has neither a file nor pasted text.
      const side = (['left', 'right'] as const).find(s => !previous[s].documentId && !previous[s].text.trim());
      return { ...previous, candidates: [...previous.candidates, id], ...(side ? { [side]: { ...previous[side], documentId: id } } : {}) };
    });
  }
  const off = (...tabs: Tab[]) => !tabs.includes(tab);
  const here = documents.filter(d => tab === 'diff' || !d.kind || d.kind === area), elsewhere = documents.filter(d => !here.includes(d));
  const named = (list: WorkspaceDocument[]) => list.filter(d => d.relativePath.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  const showFiles = tab === 'edit' ? files || !opened : tab !== 'ver' || history, empty = <p className="box pad">{!active ? L('Chọn thư mục chứa file .txt, .md, .mdc, .yaml hoặc .yml. Không cần API key.', 'Choose a folder with .txt, .md, .mdc, .yaml or .yml files. No API key is needed.') : here.length ? L('Chọn một file trong danh sách để bắt đầu.', 'Choose a file from the list to start.')
    : L('Khu này chưa có file. Tạo file mới, hoặc mở một file ở “Khu khác” rồi đổi khu cho nó.', 'This area has no files yet. Create one, or open a file under “Other areas” and move it here.')}</p>;
  const revisionOptions = opened?.revisions.map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {when(r.observedAt)}{adv ? ` · ${r.id.slice(0, 8)}` : ''}</option>);
  const folders = <>
        <label><span>{L('Thư mục', 'Folder')}</span><select aria-label={L('Workspace đã đăng ký', 'Registered folder')} title={workspaces.find(w => w.id === active)?.rootPath} value={active} disabled={busy} onChange={e => void selectWorkspace(e.target.value)}>
          <option value="" disabled>{L('Chọn thư mục', 'Choose a folder')}</option>
          {workspaces.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}
        </select></label>
        <div className="row">
          {window.promptManagerDesktop && <button disabled={busy} onClick={() => void perform(async () => {
            const selected = await window.promptManagerDesktop!.chooseWorkspace();
            if (selected) { setRoot(selected); await registerWorkspace(selected); }
          })}>{L('Mở workspace…', 'Open folder…')}</button>}
          <button disabled={busy || !active} onClick={() => void perform(async () => { await scan(active); setNotice(['Đã quét lại file trên đĩa.', 'Files on disk were scanned again.']); })}>{L('Quét lại', 'Rescan')}</button>
        </div>
        <details key={active ? 'more' : 'first'} open={!active && tab !== 'diff'}><summary>{L('Thêm thư mục', 'Add a folder')}</summary>
        <form onSubmit={e => { e.preventDefault(); void perform(async () => { await registerWorkspace(root); }); }}>
          <input aria-label={L('Đường dẫn workspace', 'Folder path')} placeholder={L('Dán đường dẫn thư mục', 'Paste a folder path')} value={root} onChange={e => setRoot(e.target.value)} />
          <button disabled={busy || !root.trim()}>{L('Đăng ký thư mục', 'Add folder')}</button>
        </form></details>
        {!!active && tab !== 'diff' && <form className="inline" onSubmit={e => { e.preventDefault(); void perform(createFile); }}>
          <input aria-label={L('Tên file mới', 'New file name')} placeholder={area === 'agents' ? 'AGENTS.md' : L('Tên file mới', 'New file name')} value={fileName} onChange={e => setFileName(e.target.value)} />
          <button disabled={busy || !fileName.trim()}>{L('Tạo file', 'Create file')}</button>
        </form>}</>;
  return <div id="document-workspace" hidden={off('home', 'edit', 'diff', 'audit', 'log', 'ver')}>
    {error && <div role="alert" className="note bad">{say(error)}</div>}
    {notice && <div role="status" className="note">{say(notice)}</div>}
    {!!warnings.length && <div role="alert" className="note">{warnings.map(say).join('\n')}</div>}
    {tab === 'home' && <Home documents={documents} unsaved={unsaved} pick={pickArea} open={id => { setSettings({ tab: 'edit' }); void openDocument(id); }}
      resume={[...new Set([...documents.filter(d => unsaved.has(d.id)), ...resumable(documents)])].slice(0, 6)}>
      <p>{L('File mới thuộc khu đang chọn', 'A new file belongs to the chosen area')}: <strong>{say(AREAS[area].name)}</strong></p>{folders}</Home>}
    <div className={tab === 'diff' ? 'work pair' : showFiles && !off('edit', 'ver') ? 'work' : 'work alone'}>
      <aside hidden={!showFiles || off('edit', 'diff', 'ver')} className="box files" aria-label={L('Danh sách file', 'File list')}>
        {tab !== 'home' && folders}
        <hr />
        <input aria-label={L('Lọc tên/đường dẫn', 'Filter name or path')} placeholder={L('Lọc theo tên', 'Filter by name')} value={filter} onChange={e => { setFilter(e.target.value); setSearched(false); }} />
        <form className="inline" hidden={tab === 'diff'} onSubmit={e => { e.preventDefault(); void perform(async () => {
          const data = await api<{ hits: SearchHit[]; errors: string[] }>(`/workspaces/${active}/search?q=${encodeURIComponent(query)}`);
          setHits(data.hits); setWarnings(data.errors); setSearched(true);
          await scan(active);
        }); }}>
          <input aria-label={L('Tìm nội dung', 'Search text')} value={query} onChange={e => { setQuery(e.target.value); setSearched(false); }} placeholder={L('Tìm trong nội dung', 'Search inside files')} />
          <button disabled={busy || !active}>{L('Tìm', 'Search')}</button>
        </form>
        {searched && tab !== 'diff' ? <div className="hits"><p>{n(hits.length)} {L('kết quả', 'results')}</p><button onClick={() => setSearched(false)}>{L('Về danh sách file', 'Back to the file list')}</button>
          {hits.map(hit => <button className="hit" key={`${hit.document.id}:${hit.line}`} disabled={busy}
            onClick={() => void openDocument(hit.document.id, hit.line)}>{hit.document.relativePath}:{hit.line}<small>{hit.preview}</small></button>)}
        </div> : <fieldset disabled={busy}><FileTree documents={named(here)}
          selected={opened?.document.id} open={id => void openDocument(id)} candidates={comparison.candidates} toggle={tab === 'diff' ? toggleCandidate : undefined} />
          {!!elsewhere.length && <details key={filter ? 'found' : 'all'} open={!!filter}><summary>{L('Khu khác', 'Other areas')} ({n(named(elsewhere).length)})</summary><FileTree documents={named(elsewhere)} selected={opened?.document.id} open={id => void openDocument(id)} candidates={[]} /></details>}</fieldset>}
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
              setOpened(previous => previous && { ...previous, document }); setDocuments(prev => prev.map(d => d.id === document.id ? document : d)); if (document.kind) setSettings({ area: document.kind });
            })}>
              <option value="">{opened.document.kindBasis === 'set' ? L('Để app tự đoán', 'Let the app guess') : `${opened.document.kind ? say(AREAS[opened.document.kind].name) : L('Chưa rõ khu', 'Area unclear')} (${L('tự đoán', 'guessed')})`}</option>
              {KINDS.map(k => <option key={k} value={k}>{say(AREAS[k].name)}</option>)}</select>
            {(adv || dirty || external) && <button disabled={busy} onClick={() => void openDocument(opened.document.id)}>{L('Mở lại file', 'Reopen file')}</button>}
            {dirty && <button disabled={busy} onClick={() => { if (window.confirm(L('Bỏ draft và nạp nội dung hiện tại trên đĩa? Bản nháp này vẫn nằm trong Bản khôi phục thêm 7 ngày.', 'Discard your draft and load the text on disk? The draft stays among the recovery copies for 7 days.'))) {
              const { id } = opened.document; void flush().then(() => forget(id)).then(() => openDocument(id));
            } }}>{L('Bỏ draft / nạp lại', 'Discard draft')}</button>}
            <button aria-pressed={recovery} onClick={() => { void flush().then(() => setRecovery(!recovery)); }}>{L('Bản khôi phục', 'Recovery copies')}</button>
            <button className="go" disabled={busy} onClick={() => void perform(async () => {
              await flush();
              const data = await api<OpenDocument>(`/documents/${opened.document.id}`, draft, 'PUT');
              localStorage.removeItem(draftKey(opened.document.id)); mark(opened.document.id, false);
              setOpened(data); setDraft({ content: normalized(data.content), expectedHash: data.hash });
              setDocuments(prev => prev.map(d => d.id === data.document.id ? data.document : d));
              setOldId(data.revisions.at(-2)?.id || data.revisions[0].id); setNewId(data.revisions.at(-1)!.id); setDiff(null);
              setNotice(['Đã lưu file và xác nhận revision.', 'File saved and its revision confirmed.']);
            })}>{L('Lưu file', 'Save file')}</button>
          </div>
          {external && <p className="note">{L('File trên đĩa khác bản đang mở; lưu sẽ kiểm tra xung đột.', 'The file on disk differs from the one you opened; saving will check for a conflict.')}</p>}
          {opened.lineEnding === 'mixed' && <p className="note">{L('Line ending hỗn hợp: có thể đọc, từ chối lưu thay đổi để tránh chuyển đổi âm thầm.', 'Mixed line endings: the file can be read, but changes will not be saved, to avoid a silent conversion.')}</p>}
          {opened.parsed.error && <p role="alert" className="note">{L('YAML không hợp lệ; vẫn sửa và so sánh được.', 'The YAML is not valid; you can still edit and compare.')} {opened.parsed.error}</p>}
          {recovery && <RecoveryPanel documentId={opened.document.id} text={draft.content} restore={text => { changeContent(text); setRecovery(false); setNotice(['Đã đưa bản khôi phục vào bản nháp. File trên đĩa chưa đổi.', 'The recovery copy is now your draft. The file on disk has not changed.']); }} />}
          <div className="two">
            <div className="box editor">
              <textarea ref={editor} aria-label={L('Nội dung tài liệu', 'Document text')} spellCheck={false} disabled={busy} value={draft.content}
                onSelect={e => { keep(CARET, { id: opened.document.id, at: e.currentTarget.selectionStart }); if (!dirty && !external) capture(e.currentTarget, { kind: 'current', documentId: opened.document.id }, opened.hash); else setPendingSelection(null); }} onChange={e => changeContent(e.target.value)} />
              <div className="foot row"><small>{dirty ? L('Lưu trước rồi mới kiểm tra được một đoạn.', 'Save first to check a passage.') : L('Bôi đen một đoạn để kiểm tra riêng.', 'Select a passage to check it alone.')}</small>
                <button disabled={dirty || !pendingSelection} onClick={() => setSettings({ tab: 'audit' })}>{L('Đưa sang Kiểm tra', 'Take to Audit')}</button></div>
            </div>
            <SidePane key={opened.document.id} documentId={opened.document.id} path={opened.document.relativePath} value={draft.content} kind={opened.document.kind || area} goLine={line => goLine(line, draft.content)} />
          </div>
          {adv && <p data-testid="structure-check" className="tech">{L('Kiểm tra cấu trúc bản đã lưu:', 'Structure check of the saved file:')} {structureSummary(opened.stats, lang)}</p>}
        </div>}
      </div>
      <div hidden={off('diff')} className="cells"><ComparisonPanel workspaceId={active} onRecorded={setRecorded} onFact={setOperationDiff} selection={comparison} setSelection={setComparison} documents={documents} onLoaded={result => {
        setDocuments(previous => previous.map(doc => {
          const source = [result.left, result.right].find(s => s.kind === 'current' && s.documentId === doc.id);
          return source ? { ...doc, currentHash: source.contentHash, relativePath: source.relativePath, missing: 0 } : doc;
        }));
      }} /></div>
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
      <div hidden={off('audit')}><OperationPanel visible={tab === 'audit'} workspaceId={active} pending={pendingSelection} diff={operationDiff} documents={documents} opened={opened} draft={draft?.content} apply={text => { changeContent(text); setSettings({ tab: 'edit' }); }} /></div>
    </div>
  </div>;
}
