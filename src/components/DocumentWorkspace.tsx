import React, { useEffect, useRef, useState } from 'react';
import OperationPanel from './OperationPanel';
import ChangelogPanel from './ChangelogPanel';
import InstructionPreview from './InstructionPreview';
import { structureSummary } from '../verification';
import type { RecordedChange } from '../changelog-types';
import type { TextSelection, OperationRequest } from '../operation-types';
import type { Workspace, WorkspaceDocument, OpenDocument, SearchHit, DocumentDiff, DiffRow, Revision, ComparisonSource, DocumentComparison } from '../workspace-types';

async function api<T>(route: string, body?: unknown, method = 'POST'): Promise<T> {
  const res = await fetch(`/api/local${route}`, body === undefined ? {} : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const normalized = (text: string) => text.replace(/\r\n/g, '\n');
const draftKey = (id: string) => `document-draft-${id}`;
type Draft = { content: string; expectedHash: string };
type ComparisonSide = { documentId: string; revisionId: string };
type ComparisonSelection = { candidates: string[]; left: ComparisonSide; right: ComparisonSide };
const emptySide = (): ComparisonSide => ({ documentId: '', revisionId: '' });
const emptyComparison = (): ComparisonSelection => ({ candidates: [], left: emptySide(), right: emptySide() });

function FileTree({ documents, selected, open, candidates, toggle, prefix = '' }: {
  documents: WorkspaceDocument[]; selected?: string; open: (id: string) => void; prefix?: string;
  candidates: string[]; toggle: (id: string) => void;
}) {
  const groups = new Map<string, WorkspaceDocument[]>();
  for (const doc of documents) {
    const rest = doc.relativePath.replace(/\\/g, '/').slice(prefix.length);
    const name = rest.split('/')[0];
    groups.set(name, [...(groups.get(name) || []), doc]);
  }
  return <ul className="pl-3 space-y-1">{[...groups].map(([name, docs]) => {
    const nested = docs[0].relativePath.replace(/\\/g, '/') !== prefix + name;
    return <li key={name}>{nested ? <details open><summary>{name}/</summary>
      <FileTree documents={docs} prefix={`${prefix}${name}/`} selected={selected} open={open} candidates={candidates} toggle={toggle} />
    </details> : <div className="flex items-start gap-1">
      <input type="checkbox" aria-label={`Chọn so sánh ${docs[0].relativePath}`} checked={candidates.includes(docs[0].id)} onChange={() => toggle(docs[0].id)} />
      <button disabled={!!docs[0].missing} title={docs[0].relativePath}
      className={`text-left w-full p-1 rounded break-all ${selected === docs[0].id ? 'bg-blue-100' : ''} ${docs[0].missing ? 'text-gray-400 line-through' : ''}`}
      onClick={() => open(docs[0].id)}>{name} <small className="text-gray-500">{docs[0].missing ? '(đã xóa)' : docs[0].type}</small>
      {docs[0].structure?.error && <small className="block text-amber-700">Lỗi parse/encoding</small>}
      {selected === docs[0].id && <small className="block text-blue-700">Đang mở</small>}</button></div>}</li>;
  })}</ul>;
}

export function PhysicalDiff({ diff, onFact }: { diff: DocumentDiff; onFact?: (id: string) => void }) {
  const [layout, setLayout] = useState<'split' | 'inline'>('split');
  const [change, setChange] = useState(0);
  const leftPane = useRef<HTMLDivElement>(null), rightPane = useRef<HTMLDivElement>(null), inlinePane = useRef<HTMLDivElement>(null);
  useEffect(() => { setChange(0); }, [diff]);
  function jump(index: number) {
    if (!diff.facts.length) return;
    const next = (index + diff.facts.length) % diff.facts.length;
    setChange(next); onFact?.(diff.facts[next].id);
    const factId = diff.facts[next].id;
    for (const pane of [leftPane.current, rightPane.current, inlinePane.current]) {
      const anchor = pane?.querySelector<HTMLElement>(`[data-change="${factId}"]`);
      if (pane && anchor) pane.scrollTo({ top: pane.scrollTop + anchor.getBoundingClientRect().top
        - pane.getBoundingClientRect().top - (pane.clientHeight - anchor.offsetHeight) / 2 });
    }
  }
  function words(row: DiffRow, side: 'old' | 'new') {
    if (!row.words) return side === 'old' ? row.oldText : row.newText;
    return row.words.filter(p => side === 'old' ? !p.added : !p.removed).map((p, i) =>
      <span key={i} className={p.added ? 'bg-green-200' : p.removed ? 'bg-red-200' : ''}>{p.value}</span>);
  }
  return <section aria-label="So sánh revision" className="border rounded mt-3">
    <div className="flex flex-wrap items-center gap-2 p-2 bg-gray-100 sticky top-0">
      <button aria-pressed={layout === 'split'} onClick={() => setLayout('split')}>Hai cột</button>
      <button aria-pressed={layout === 'inline'} onClick={() => setLayout('inline')}>Liền dòng</button>
      <button disabled={!diff.facts.length} onClick={() => jump(change - 1)}>Thay đổi trước</button>
      <button disabled={!diff.facts.length} onClick={() => jump(change + 1)}>Thay đổi sau</button>
      <span>{diff.facts.length ? change + 1 : 0}/{diff.facts.length} vùng thay đổi</span>
      <select aria-label="Chọn vùng thay đổi" value={diff.facts[change]?.id || ''} disabled={!diff.facts.length}
        onChange={e => jump(diff.facts.findIndex(f => f.id === e.target.value))}>
        {!diff.facts.length && <option value="">Không có thay đổi</option>}
        {diff.facts.map((f, i) => <option key={f.id} value={f.id}>{i + 1}: {f.type} ({f.oldRange?.start ?? '—'} → {f.newRange?.start ?? '—'})</option>)}
      </select>
      {onFact && <button disabled={!diff.facts.length} onClick={() => onFact(diff.facts[change].id)}>Dùng vùng thay đổi cho LLM</button>}
    </div>
    <div data-testid="physical-diff" data-layout={layout} className="font-mono text-xs">
      {layout === 'split' ? <div className="flex min-w-0">
        {(['old', 'new'] as const).map((side, sideIndex) => <React.Fragment key={side}>
          {sideIndex === 1 && <div role="separator" aria-orientation="vertical" aria-label="Vạch chia hai bản" className="w-1 shrink-0 bg-gray-500" />}
          <div ref={side === 'old' ? leftPane : rightPane} data-testid={`diff-${side}-pane`} aria-label={side === 'old' ? 'Bản bên trái' : 'Bản bên phải'}
            tabIndex={0} className="flex-1 min-w-0 overflow-auto overscroll-contain max-h-96">
            {diff.rows.map((row, i) => <pre key={i} data-change={row.factId} data-row={i}
              data-line={side === 'old' ? row.oldLine : row.newLine}
              className={`whitespace-pre-wrap break-all p-1 min-h-6 border-l-4 ${row.factId === diff.facts[change]?.id ? 'border-blue-500' : 'border-transparent'} ${row.type === 'unchanged' ? '' : side === 'old' ? 'bg-red-50' : 'bg-green-50'}`}>
              {(side === 'old' ? row.oldLine : row.newLine) ?? ' '} {words(row, side)}
            </pre>)}
          </div>
        </React.Fragment>)}
      </div> : <div ref={inlinePane} className="overflow-auto overscroll-contain max-h-96">
      {diff.rows.map((row, i) => <div key={i} data-change={row.factId} className={row.factId === diff.facts[change]?.id ? 'border-l-4 border-blue-500' : 'border-l-4 border-transparent'}>
        {row.type === 'unchanged' ? <pre className="whitespace-pre-wrap p-1"> {row.newLine} {row.newText}</pre> : <>
          {row.oldText !== undefined && <pre className="whitespace-pre-wrap break-all p-1 bg-red-50">− {row.oldLine} {words(row, 'old')}</pre>}
          {row.newText !== undefined && <pre className="whitespace-pre-wrap break-all p-1 bg-green-50">+ {row.newLine} {words(row, 'new')}</pre>}
        </>}
      </div>)}</div>}
    </div>
    <p className="text-xs p-2 text-gray-500">CRLF/LF được coi tương đương khi so sánh. Dòng trống cuối biểu thị newline cuối file.</p>
    {(diff.oldStructure || diff.newStructure) && <details className="p-2"><summary>Cấu trúc và phạm vi nguồn</summary>
      <div className="grid grid-cols-2 gap-2">{[diff.oldStructure, diff.newStructure].map((structure, side) => <div key={side}>
        <strong>{side === 0 ? 'Bản cũ' : 'Bản mới'}</strong>
        {structure?.error && <p className="text-amber-700 whitespace-pre-wrap">{structure.error}</p>}
        {structure?.entries.filter(e => e.title).map((e, i) => <p key={i} className="text-xs break-all">{e.title} · {e.line}–{e.endLine}</p>)}
      </div>)}</div>
    </details>}
  </section>;
}

function ComparisonPanel({ selection, setSelection, documents, onLoaded, onFact, workspaceId, onRecorded }: {
  workspaceId: string; onRecorded: (change: RecordedChange) => void;
  selection: ComparisonSelection; setSelection: React.Dispatch<React.SetStateAction<ComparisonSelection>>;
  documents: WorkspaceDocument[]; onLoaded: (result: DocumentComparison) => void; onFact: (diff?: OperationRequest['diff']) => void;
}) {
  const [histories, setHistories] = useState<Record<string, Revision[]>>({});
  const [result, setResult] = useState<DocumentComparison | null>(null);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const [comparing, setComparing] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    onFact(undefined); generation.current++; setResult(null); setError(''); setStale(false); setComparing(false);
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
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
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
    setComparing(true); setError(''); setResult(null); setStale(false);
    const source = (side: ComparisonSide): ComparisonSource => side.revisionId
      ? { kind: 'revision', revisionId: side.revisionId } : { kind: 'current', documentId: side.documentId };
    try {
      const data = await api<DocumentComparison>('/diff', { left: source(selection.left), right: source(selection.right) });
      if (token !== generation.current) return;
      onLoaded(data); setResult(data);
    } catch (e) { if (token === generation.current) setError(e instanceof Error ? e.message : String(e)); }
    finally { if (token === generation.current) setComparing(false); }
  }
  return <section aria-label="So sánh tài liệu" className="border rounded p-3 mb-4">
    <h2 className="font-bold">So sánh tài liệu · Đã chọn {selection.candidates.length}</h2>
    {!selection.candidates.length && <p>Đánh dấu tài liệu trong cây thư mục để chọn cặp A/B.</p>}
    {(['left', 'right'] as const).map((side, index) => {
      const value = selection[side], label = index === 0 ? 'A' : 'B';
      return <div key={side} className="flex flex-wrap items-center gap-2 my-2">
        <label>{label}: <select aria-label={`Tài liệu ${label}`} value={value.documentId}
          onChange={e => changeSide(side, { documentId: e.target.value, revisionId: '' })}>
          <option value="">Chọn tài liệu</option>
          {documents.filter(d => selection.candidates.includes(d.id)).map(d => <option key={d.id} value={d.id}>{d.relativePath}{d.missing ? ' (đã mất file)' : ''}</option>)}
        </select></label>
        <label>Nguồn <select aria-label={`Nguồn ${label}`} disabled={!value.documentId} value={value.revisionId}
          onChange={e => changeSide(side, { ...value, revisionId: e.target.value })}>
          <option value="">CURRENT · file trên đĩa</option>
          {(histories[value.documentId] || []).map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {r.observedAt} · {r.id.slice(0, 8)}</option>)}
        </select></label>
      </div>;
    })}
    <div className="flex gap-2">
      <button disabled={!selection.left.documentId || !selection.right.documentId} onClick={() => {
        generation.current++; setSelection(previous => ({ ...previous, left: previous.right, right: previous.left }));
      }}>Đổi A/B</button>
      <button disabled={comparing || !selection.left.documentId || !selection.right.documentId} onClick={() => void compare()}>
        {comparing ? 'Đang so sánh…' : 'So sánh A/B'}
      </button>
    </div>
    <p className="text-xs text-gray-500 mt-2">CURRENT đọc file khi so sánh, không dùng draft. Quét lại để kiểm tra thay đổi bên ngoài.</p>
    {stale && <p role="status" className="bg-yellow-50 p-2">Nguồn CURRENT đã thay đổi hoặc mất file. Hãy so sánh lại để nạp dữ liệu mới.</p>}
    {error && <p role="alert" className="bg-red-50 p-2 whitespace-pre-wrap">{error}</p>}
    {result && <>
      <div className="text-xs break-all my-2" data-testid="comparison-provenance">
        {[result.left, result.right].map((source, i) => <p key={i}>
          {i === 0 ? 'A' : 'B'}: {source.relativePath} · {source.kind === 'current' ? 'CURRENT' : `revision ${source.revisionId}`} · {source.type} · SHA-256 {source.contentHash}
        </p>)}
      </div>
      {!result.facts.length && <p>Không có thay đổi</p>}
      <button disabled={comparing || !result.facts.length} onClick={() => {
        const token = generation.current; setComparing(true); setError('');
        const source = (s: DocumentComparison['left']): ComparisonSource => s.kind === 'current' ? { kind: 'current', documentId: s.documentId } : { kind: 'revision', revisionId: s.revisionId! };
        void api<RecordedChange>('/changes', { workspaceId, left: source(result.left), right: source(result.right), leftHash: result.left.contentHash, rightHash: result.right.contentHash })
          .then(change => { if (token === generation.current) { onRecorded(change); } })
          .catch(e => { if (token === generation.current) setError(e.message); })
          .finally(() => { if (token === generation.current) setComparing(false); });
      }}>Ghi Change</button>
      <a href="#changelog-panel">Xem trong Changelog</a>
      <PhysicalDiff diff={result} onFact={id => onFact({ left: result.left.kind === 'current' ? { kind: 'current', documentId: result.left.documentId } : { kind: 'revision', revisionId: result.left.revisionId! }, right: result.right.kind === 'current' ? { kind: 'current', documentId: result.right.documentId } : { kind: 'revision', revisionId: result.right.revisionId! }, leftHash: result.left.contentHash, rightHash: result.right.contentHash, factIds: [id] })} />
    </>}
  </section>;
}

export default function DocumentWorkspace() {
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
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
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
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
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
      area.scrollTop = Math.max(0, (line - 3) * 21);
    });
  }
  async function openDocument(id: string, line?: number) {
    await perform(async () => {
      const data = await api<OpenDocument>(`/documents/${id}`);
      let restored: Draft | null = null;
      const saved = localStorage.getItem(draftKey(id));
      if (saved) {
        const value = JSON.parse(saved);
        if (typeof value.content !== 'string' || typeof value.expectedHash !== 'string') throw new Error('Draft không hợp lệ; chưa ghi đè dữ liệu.');
        restored = value;
      }
      setOpened(data); setDraft(restored || { content: normalized(data.content), expectedHash: data.hash });
      setOldId(data.revisions.at(-2)?.id || data.revisions[0]?.id || '');
      setNewId(data.revisions.at(-1)?.id || ''); setDiff(null); setSnapshot(null);
      setDocuments(prev => prev.map(d => d.id === id ? data.document : d));
      setNotice(restored ? (restored.expectedHash !== data.hash ? 'Đã phục hồi draft; file trên đĩa đã thay đổi. Lưu sẽ bị chặn để tránh ghi đè.' : 'Đã phục hồi draft chưa lưu.') : '');
      if (line) goLine(line, restored?.content ?? data.content);
    });
  }
  function changeContent(content: string) {
    if (!opened || !draft) return;
    const next = { ...draft, content };
    setDraft(next);
    try { localStorage.setItem(draftKey(opened.document.id), JSON.stringify(next)); }
    catch { setError('Không lưu được draft vào trình duyệt. Nội dung vẫn trong editor; hãy sao chép trước khi đóng.'); }
  }
  async function selectWorkspace(id: string) {
    await perform(async () => {
      await scan(id); setActive(id); setOpened(null); setDraft(null); setHits([]); setSearched(false); setDiff(null); setSnapshot(null);
      setComparison(emptyComparison()); setFilter('');
    });
  }
  async function registerWorkspace(rootPath: string) {
    const w = await api<Workspace>('/workspaces', { rootPath });
    setWorkspaces(prev => [w, ...prev.filter(p => p.id !== w.id)]); setActive(w.id);
    setOpened(null); setDraft(null); setHits([]); setSearched(false); setDiff(null); setSnapshot(null);
    setComparison(emptyComparison()); setFilter(''); await scan(w.id);
  }
  function toggleCandidate(id: string) {
    setComparison(previous => {
      if (previous.candidates.includes(id)) return {
        candidates: previous.candidates.filter(candidate => candidate !== id),
        left: previous.left.documentId === id ? emptySide() : previous.left,
        right: previous.right.documentId === id ? emptySide() : previous.right,
      };
      return { candidates: [...previous.candidates, id],
        left: !previous.left.documentId ? { documentId: id, revisionId: '' } : previous.left,
        right: previous.left.documentId && !previous.right.documentId ? { documentId: id, revisionId: '' } : previous.right };
    });
  }
  return <div id="document-workspace" className="flex-1 flex flex-col min-h-0 text-sm bg-white [&_button]:border [&_button]:rounded [&_button]:px-2 [&_button]:py-1 [&_button]:disabled:opacity-40 [&_input]:border [&_input]:rounded [&_input]:p-2 [&_select]:border [&_select]:rounded [&_select]:p-1">
    <div className="p-3 border-b flex flex-wrap gap-2 items-center">
      <label>Workspace <select aria-label="Workspace đã đăng ký" value={active} disabled={busy} onChange={e => void selectWorkspace(e.target.value)}>
        <option value="" disabled>Chọn workspace</option>
        {workspaces.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}
      </select></label>
      <form className="flex gap-2 flex-1" onSubmit={e => { e.preventDefault(); void perform(async () => {
        await registerWorkspace(root);
      }); }}>
        <input aria-label="Đường dẫn workspace" className="min-w-40 flex-1" placeholder="Đường dẫn tuyệt đối tới thư mục có sẵn" value={root} onChange={e => setRoot(e.target.value)} />
        <button disabled={busy || !root.trim()}>Đăng ký thư mục</button>
      </form>
      {window.promptManagerDesktop && <button disabled={busy} onClick={() => void perform(async () => {
        const selected = await window.promptManagerDesktop!.chooseWorkspace();
        if (selected) { setRoot(selected); await registerWorkspace(selected); }
      })}>Mở workspace…</button>}
      <button disabled={busy || !active} onClick={() => void perform(async () => { await scan(active); setNotice('Đã quét lại file trên đĩa.'); })}>Quét lại</button>
    </div>
    {error && <div role="alert" className="p-3 bg-red-50 text-red-800 whitespace-pre-wrap">{error}</div>}
    {notice && <div role="status" className="p-2 bg-blue-50">{notice}</div>}
    {!!warnings.length && <div role="alert" className="p-2 bg-yellow-50 whitespace-pre-wrap">{warnings.join('\n')}</div>}
    <div className="flex flex-1 overflow-hidden">
      <aside className="w-80 shrink-0 border-r p-3 overflow-auto">
        <label className="block mb-3">Lọc tên/đường dẫn
          <input aria-label="Lọc tên/đường dẫn" className="w-full" value={filter} onChange={e => { setFilter(e.target.value); setSearched(false); }} />
        </label>
        <form className="flex gap-1 mb-3" onSubmit={e => { e.preventDefault(); void perform(async () => {
          const data = await api<{ hits: SearchHit[]; errors: string[] }>(`/workspaces/${active}/search?q=${encodeURIComponent(query)}`);
          setHits(data.hits); setWarnings(data.errors); setSearched(true);
          await scan(active);
        }); }}>
          <input aria-label="Tìm nội dung" className="w-full min-w-0" value={query} onChange={e => { setQuery(e.target.value); setSearched(false); }} placeholder="Tên file, nội dung, heading, YAML" />
          <button disabled={busy || !active}>Tìm</button>
        </form>
        {searched ? <div><p>{hits.length} kết quả</p><button onClick={() => setSearched(false)}>Cây thư mục</button>
          {hits.map(hit => <button className="block w-full text-left my-2 break-all" key={`${hit.document.id}:${hit.line}`} disabled={busy}
            onClick={() => void openDocument(hit.document.id, hit.line)}>{hit.document.relativePath}:{hit.line}<small className="block">{hit.preview}</small></button>)}
        </div> : <fieldset disabled={busy}><FileTree documents={documents.filter(d => d.relativePath.toLocaleLowerCase().includes(filter.toLocaleLowerCase()))}
          selected={opened?.document.id} open={id => void openDocument(id)} candidates={comparison.candidates} toggle={toggleCandidate} /></fieldset>}
        {!active && <p>Chọn thư mục chứa file .txt, .md, .mdc, .yaml hoặc .yml. Không cần API key.</p>}
      </aside>
      <main className="flex-1 min-w-0 overflow-auto p-4">
        <ComparisonPanel workspaceId={active} onRecorded={setRecorded} onFact={setOperationDiff} selection={comparison} setSelection={setComparison} documents={documents} onLoaded={result => {
          setDocuments(previous => previous.map(doc => {
            const source = [result.left, result.right].find(s => s.kind === 'current' && s.documentId === doc.id);
            return source ? { ...doc, currentHash: source.contentHash, relativePath: source.relativePath, missing: 0 } : doc;
          }));
        }} />
        {!opened || !draft ? <p>Chọn file trong workspace để mở và sửa nội dung.</p> : <>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <h2 className="font-bold break-all">{opened.document.relativePath}{dirty ? ' • chưa lưu' : ''}</h2>
            <span className="text-xs">UTF-8{opened.bom ? ' BOM' : ''} · {opened.lineEnding}</span>
            <button disabled={busy} onClick={() => void perform(async () => {
              const data = await api<OpenDocument>(`/documents/${opened.document.id}`, draft, 'PUT');
              localStorage.removeItem(draftKey(opened.document.id));
              setOpened(data); setDraft({ content: normalized(data.content), expectedHash: data.hash });
              setDocuments(prev => prev.map(d => d.id === data.document.id ? data.document : d));
              setOldId(data.revisions.at(-2)?.id || data.revisions[0].id); setNewId(data.revisions.at(-1)!.id); setDiff(null);
              setNotice('Đã lưu file và xác nhận revision.');
            })}>Lưu file</button>
            <button disabled={busy} onClick={() => void openDocument(opened.document.id)}>Mở lại file</button>
            <button disabled={busy} onClick={() => { if (window.confirm('Bỏ draft và nạp nội dung hiện tại trên đĩa?')) {
              localStorage.removeItem(draftKey(opened.document.id)); void openDocument(opened.document.id);
            } }}>Bỏ draft / nạp lại</button>
          </div>
          {external && <p className="bg-yellow-50 p-2">File trên đĩa khác bản đang mở; lưu sẽ kiểm tra xung đột.</p>}
          {opened.lineEnding === 'mixed' && <p className="bg-yellow-50 p-2">Line ending hỗn hợp: có thể đọc, từ chối lưu thay đổi để tránh chuyển đổi âm thầm.</p>}
          {opened.parsed.error && <p role="alert" className="bg-yellow-50 p-2 whitespace-pre-wrap">YAML không hợp lệ; vẫn sửa raw text và so sánh được. {opened.parsed.error}</p>}
          <div className="grid gap-3 xl:grid-cols-2 items-start">
          <textarea ref={editor} aria-label="Nội dung tài liệu" spellCheck={false} disabled={busy}
            className="w-full min-h-72 h-[40vh] border rounded p-3 font-mono text-sm leading-[21px] whitespace-pre" value={draft.content} onSelect={e => { if (!dirty && !external) capture(e.currentTarget, { kind: 'current', documentId: opened.document.id }, opened.hash); else setPendingSelection(null); }} onChange={e => changeContent(e.target.value)} />
          <InstructionPreview documentId={opened.document.id} path={opened.document.relativePath} text={draft.content} />
          </div>
          <p data-testid="structure-check" className="text-xs my-2 break-words">Kiểm tra cấu trúc bản đã lưu: {structureSummary(opened.stats)}</p>
          {!!opened.parsed.entries.length && <details className="my-2"><summary>Cấu trúc bản đã lưu</summary>{opened.parsed.entries.filter(e => e.title).map((entry, i) =>
            <button key={i} className="m-1 text-xs" onClick={() => goLine(entry.line, draft.content)}>{entry.title} · {entry.line}–{entry.endLine}</button>)}</details>}
          <section aria-label="Lịch sử revision" className="mt-4">
            <h3 className="font-bold">Lịch sử revision ({opened.revisions.length})</h3>
            <div className="flex flex-wrap gap-2 mt-2">
              <label>Bản cũ <select aria-label="Revision cũ" value={oldId} onChange={e => { setOldId(e.target.value); setDiff(null); }}>
                {opened.revisions.map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {r.observedAt} · {r.id.slice(0, 8)}</option>)}
              </select></label>
              <label>Bản mới <select aria-label="Revision mới" value={newId} onChange={e => { setNewId(e.target.value); setDiff(null); }}>
                {opened.revisions.map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {r.observedAt} · {r.id.slice(0, 8)}</option>)}
              </select></label>
              <button disabled={busy || !oldId || !newId} onClick={() => void perform(async () => setDiff(await api<DocumentDiff>(`/diff?old=${oldId}&new=${newId}`)))}>So sánh</button>
              <button disabled={busy || !oldId} onClick={() => void perform(async () => {
                const data = await api<{ content: string }>(`/revisions/${oldId}`); setSnapshot({ id: oldId, content: data.content });
              })}>Đọc snapshot cũ</button>
            </div>
            {snapshot && <details open className="my-2"><summary>Snapshot {snapshot.id}</summary><pre className="whitespace-pre-wrap border p-3 max-h-80 overflow-auto" data-testid="snapshot-content">{snapshot.content}</pre><details><summary>Chọn đoạn trong snapshot</summary><textarea aria-label="Nội dung snapshot" readOnly className="w-full h-48 font-mono border" value={normalized(snapshot.content)} onSelect={e => capture(e.currentTarget, { kind: 'revision', revisionId: snapshot.id }, opened.revisions.find(r => r.id === snapshot.id)!.contentHash)} /></details></details>}
            {diff && <PhysicalDiff diff={diff} />}
          </section>
        </>}
        <ChangelogPanel key={active} workspaceId={active} documents={documents} recorded={recorded} />
        <OperationPanel workspaceId={active} pending={pendingSelection} diff={operationDiff} documents={documents} opened={opened} draft={draft?.content} apply={changeContent} />
      </main>
    </div>
  </div>;
}
