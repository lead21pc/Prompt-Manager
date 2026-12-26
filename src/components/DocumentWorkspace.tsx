import React, { useEffect, useRef, useState } from 'react';
import OperationPanel from './OperationPanel';
import ChangelogPanel from './ChangelogPanel';
import InstructionPreview from './InstructionPreview';
import { PhysicalDiff } from './PhysicalDiff';
import { api } from '../api';
import { UiError, setSettings, toMessage, useUi } from '../settings';
import type { Message, Tab } from '../settings';
import { structureSummary } from '../verification';
import type { RecordedChange } from '../changelog-types';
import type { TextSelection, OperationRequest } from '../operation-types';
import type { Workspace, WorkspaceDocument, OpenDocument, SearchHit, DocumentDiff, Revision, ComparisonSource, DocumentComparison } from '../workspace-types';

const normalized = (text: string) => text.replace(/\r\n/g, '\n');
const draftKey = (id: string) => `document-draft-${id}`;
type Draft = { content: string; expectedHash: string };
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
  const { L, say, when, n, adv, files, lang } = useUi();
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
  }
  useEffect(() => {
    void perform(async () => {
      const data = await api<{ workspaces: Workspace[]; activeWorkspaceId?: string }>('/workspaces');
      setWorkspaces(data.workspaces);
      if (data.activeWorkspaceId) { setActive(data.activeWorkspaceId); await scan(data.activeWorkspaceId); }
    });
  }, []);
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
  function goLine(line: number, text: string) {
    requestAnimationFrame(() => {
      const area = editor.current;
      if (!area) return;
      const lines = normalized(text).split('\n');
      const offset = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0);
      area.focus(); area.setSelectionRange(offset, offset + (lines[line - 1]?.length || 0));
      // Long lines wrap, so the line number does not give the height: measure the text above in a copy with the same wrapping.
      const copy = area.cloneNode() as HTMLTextAreaElement;
      copy.style.cssText = 'position:absolute;visibility:hidden;height:0;min-height:0'; copy.removeAttribute('aria-label'); copy.style.width = `${area.offsetWidth}px`;
      copy.value = area.value.slice(0, offset); area.after(copy);
      area.scrollTop = copy.scrollHeight - area.clientHeight / 2; copy.remove();
    });
  }
  async function openDocument(id: string, line?: number) {
    if (line) setSettings({ tab: 'edit' });
    await perform(async () => {
      const data = await api<OpenDocument>(`/documents/${id}`);
      let restored: Draft | null = null;
      const saved = localStorage.getItem(draftKey(id));
      if (saved) {
        const value = JSON.parse(saved);
        if (typeof value.content !== 'string' || typeof value.expectedHash !== 'string') throw new UiError(['Draft không hợp lệ; chưa ghi đè dữ liệu.', 'The stored draft is not valid; nothing was overwritten.']);
        restored = value;
      }
      setOpened(data); setDraft(restored || { content: normalized(data.content), expectedHash: data.hash });
      setOldId(data.revisions.at(-2)?.id || data.revisions[0]?.id || '');
      setNewId(data.revisions.at(-1)?.id || ''); setDiff(null); setSnapshot(null);
      setDocuments(prev => prev.map(d => d.id === id ? data.document : d));
      setNotice(restored ? (restored.expectedHash !== data.hash ? ['Đã phục hồi draft; file trên đĩa đã thay đổi. Lưu sẽ bị chặn để tránh ghi đè.', 'Your draft was restored, but the file on disk has changed. Saving is blocked so nothing is overwritten.'] : ['Đã phục hồi draft chưa lưu.', 'Your unsaved draft was restored.']) : '');
      if (line) goLine(line, restored?.content ?? data.content);
    });
  }
  function changeContent(content: string) {
    if (!opened || !draft) return;
    const next = { ...draft, content };
    setDraft(next);
    try { localStorage.setItem(draftKey(opened.document.id), JSON.stringify(next)); }
    catch { setError(['Không giữ được draft trong app. Nội dung vẫn còn trong ô soạn; hãy sao chép trước khi đóng.', 'The draft could not be stored in the app. The text is still in the editor; copy it before closing.']); }
  }
  async function selectWorkspace(id: string) {
    await perform(async () => {
      await scan(id); setActive(id); setOpened(null); setDraft(null); setHits([]); setSearched(false); setDiff(null); setSnapshot(null);
      setComparison(withoutFiles); setFilter('');
    });
  }
  async function registerWorkspace(rootPath: string) {
    const w = await api<Workspace>('/workspaces', { rootPath });
    setWorkspaces(prev => [w, ...prev.filter(p => p.id !== w.id)]); setActive(w.id);
    setOpened(null); setDraft(null); setHits([]); setSearched(false); setDiff(null); setSnapshot(null);
    setComparison(withoutFiles); setFilter(''); await scan(w.id);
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
  const showFiles = tab !== 'edit' || files || !opened, empty = <p className="box pad">{!active ? L('Chọn thư mục chứa file .txt, .md, .mdc, .yaml hoặc .yml. Không cần API key.', 'Choose a folder with .txt, .md, .mdc, .yaml or .yml files. No API key is needed.') : L('Chọn một file trong danh sách để bắt đầu.', 'Choose a file from the list to start.')}</p>;
  const revisionOptions = opened?.revisions.map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {when(r.observedAt)}{adv ? ` · ${r.id.slice(0, 8)}` : ''}</option>);
  return <div id="document-workspace" hidden={off('edit', 'diff', 'audit', 'log', 'ver')}>
    {error && <div role="alert" className="note bad">{say(error)}</div>}
    {notice && <div role="status" className="note">{say(notice)}</div>}
    {!!warnings.length && <div role="alert" className="note">{warnings.map(say).join('\n')}</div>}
    <div className={tab === 'diff' ? 'work pair' : showFiles && !off('edit', 'ver') ? 'work' : ''}>
      <aside hidden={!showFiles || off('edit', 'diff', 'ver')} className="box files" aria-label={L('Danh sách file', 'File list')}>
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
        </div> : <fieldset disabled={busy}><FileTree documents={documents.filter(d => d.relativePath.toLocaleLowerCase().includes(filter.toLocaleLowerCase()))}
          selected={opened?.document.id} open={id => void openDocument(id)} candidates={comparison.candidates} toggle={tab === 'diff' ? toggleCandidate : undefined} /></fieldset>}
      </aside>
      <div hidden={off('edit')}>
        {!opened || !draft ? empty : <div className="stack">
          <div className="head bare">
            <h2>{opened.document.relativePath}</h2>
            <span className={`tag ${dirty ? 'mark' : ''}`}>{dirty ? L('chưa lưu', 'unsaved') : L('đã lưu', 'saved')}</span>
            {adv && <small>UTF-8{opened.bom ? ' BOM' : ''} · {opened.lineEnding}</small>}
            <button aria-pressed={!files} onClick={() => setSettings({ files: !files })}>{files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')}</button>
            <button disabled={busy} onClick={() => void openDocument(opened.document.id)}>{L('Mở lại file', 'Reopen file')}</button>
            <button disabled={busy} onClick={() => { if (window.confirm(L('Bỏ draft và nạp nội dung hiện tại trên đĩa?', 'Discard your draft and load the text on disk?'))) {
              localStorage.removeItem(draftKey(opened.document.id)); void openDocument(opened.document.id);
            } }}>{L('Bỏ draft / nạp lại', 'Discard draft')}</button>
            <button className="go" disabled={busy} onClick={() => void perform(async () => {
              const data = await api<OpenDocument>(`/documents/${opened.document.id}`, draft, 'PUT');
              localStorage.removeItem(draftKey(opened.document.id));
              setOpened(data); setDraft({ content: normalized(data.content), expectedHash: data.hash });
              setDocuments(prev => prev.map(d => d.id === data.document.id ? data.document : d));
              setOldId(data.revisions.at(-2)?.id || data.revisions[0].id); setNewId(data.revisions.at(-1)!.id); setDiff(null);
              setNotice(['Đã lưu file và xác nhận revision.', 'File saved and its revision confirmed.']);
            })}>{L('Lưu file', 'Save file')}</button>
          </div>
          {external && <p className="note">{L('File trên đĩa khác bản đang mở; lưu sẽ kiểm tra xung đột.', 'The file on disk differs from the one you opened; saving will check for a conflict.')}</p>}
          {opened.lineEnding === 'mixed' && <p className="note">{L('Line ending hỗn hợp: có thể đọc, từ chối lưu thay đổi để tránh chuyển đổi âm thầm.', 'Mixed line endings: the file can be read, but changes will not be saved, to avoid a silent conversion.')}</p>}
          {opened.parsed.error && <p role="alert" className="note">{L('YAML không hợp lệ; vẫn sửa và so sánh được.', 'The YAML is not valid; you can still edit and compare.')} {opened.parsed.error}</p>}
          <div className="two">
            <div className="box editor">
              <textarea ref={editor} aria-label={L('Nội dung tài liệu', 'Document text')} spellCheck={false} disabled={busy} value={draft.content}
                onSelect={e => { if (!dirty && !external) capture(e.currentTarget, { kind: 'current', documentId: opened.document.id }, opened.hash); else setPendingSelection(null); }} onChange={e => changeContent(e.target.value)} />
              <div className="foot row"><small>{dirty ? L('Lưu file trước khi nhờ model kiểm tra một đoạn.', 'Save the file before asking a model to check a passage.') : L('Bôi đen một đoạn để nhờ model kiểm tra.', 'Select a passage to have a model check it.')}</small>
                <button disabled={dirty || !pendingSelection} onClick={() => setSettings({ tab: 'audit' })}>{L('Đưa sang Kiểm tra', 'Take to Audit')}</button></div>
            </div>
            <InstructionPreview documentId={opened.document.id} path={opened.document.relativePath} text={draft.content} />
          </div>
          {adv && <p data-testid="structure-check" className="tech">{L('Kiểm tra cấu trúc bản đã lưu:', 'Structure check of the saved file:')} {structureSummary(opened.stats, lang)}</p>}
          {!!opened.parsed.entries.length && <details className="box"><summary>{L('Mục lục bản đã lưu', 'Outline of the saved file')}</summary><div className="row pad">{opened.parsed.entries.filter(e => e.title).map((entry, i) =>
            <button key={i} onClick={() => goLine(entry.line, draft.content)}>{entry.title} · {entry.line}–{entry.endLine}</button>)}</div></details>}
        </div>}
      </div>
      <div hidden={off('diff')} className="cells"><ComparisonPanel workspaceId={active} onRecorded={setRecorded} onFact={setOperationDiff} selection={comparison} setSelection={setComparison} documents={documents} onLoaded={result => {
        setDocuments(previous => previous.map(doc => {
          const source = [result.left, result.right].find(s => s.kind === 'current' && s.documentId === doc.id);
          return source ? { ...doc, currentHash: source.contentHash, relativePath: source.relativePath, missing: 0 } : doc;
        }));
      }} /></div>
      <div hidden={off('ver')}>
        {!opened ? empty : <section aria-label={L('Lịch sử revision', 'Revision history')} className="stack">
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
        </section>}
      </div>
      <div hidden={off('log')}><ChangelogPanel key={active} visible={tab === 'log'} workspaceId={active} documents={documents} recorded={recorded} /></div>
      <div hidden={off('audit')}><OperationPanel visible={tab === 'audit'} workspaceId={active} pending={pendingSelection} diff={operationDiff} documents={documents} opened={opened} draft={draft?.content} apply={text => { changeContent(text); setSettings({ tab: 'edit' }); }} /></div>
    </div>
  </div>;
}
