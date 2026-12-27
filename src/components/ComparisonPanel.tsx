import React, { useEffect, useRef, useState } from 'react';
import CompareDashboard from './CompareDashboard';
import { FILE_DRAG } from './FileTree';
import { PhysicalDiff } from './PhysicalDiff';
import { api } from '../api';
import { DEFAULTS, setSettings, toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import { keep, stored } from '../storage';
import type { RecordedChange } from '../changelog-types';
import type { OperationRequest } from '../operation-types';
import { setPluginContext } from '../plugin-host';
import type { ComparisonSource, DocumentComparison, Revision, WorkspaceDocument } from '../workspace-types';

/** Without a document, the side is the pasted text. */
type ComparisonSide = { documentId: string; revisionId: string; text: string };
type SideName = 'left' | 'right';
/** run goes up when picking a file completes the pair, which compares it at once. */
export type ComparisonSelection = { candidates: string[]; left: ComparisonSide; right: ComparisonSide; run: number };
const SIDES = ['left', 'right'] as const, LABEL = { left: 'A', right: 'B' } as const;
const emptySide = (): ComparisonSide => ({ documentId: '', revisionId: '', text: '' });
export const emptyComparison = (): ComparisonSelection => ({ candidates: [], left: emptySide(), right: emptySide(), run: 0 });
const complete = (c: ComparisonSelection): ComparisonSelection => c.left.documentId && c.right.documentId ? { ...c, run: c.run + 1 } : c;
/** Puts a file on one side. A file that already stands on the other side changes places with this one. */
function put(c: ComparisonSelection, side: SideName, documentId: string): ComparisonSelection {
  const other = side === 'left' ? 'right' : 'left', candidates = c.candidates.includes(documentId) ? c.candidates : [...c.candidates, documentId];
  if (c[side].documentId === documentId) return c;
  if (c[other].documentId === documentId) return complete({ ...c, left: c.right, right: c.left });
  return complete({ ...c, candidates, [side]: { ...c[side], documentId, revisionId: '' } });
}
export function tick(c: ComparisonSelection, id: string): ComparisonSelection {
  if (c.candidates.includes(id)) {
    const without = (side: ComparisonSide) => side.documentId === id ? { ...emptySide(), text: side.text } : side;
    return { ...c, candidates: c.candidates.filter(candidate => candidate !== id), left: without(c.left), right: without(c.right) };
  }
  // A ticked file goes to the first side that has neither a file nor pasted text.
  const side = SIDES.find(s => !c[s].documentId && !c[s].text.trim());
  return side ? put(c, side, id) : { ...c, candidates: [...c.candidates, id] };
}

/** Pairs of files compared lately, newest first, so one click brings a pair back. */
type PairSide = { workspaceId: string; documentId: string; revisionId: string; path: string };
type RecentPair = { left: PairSide; right: PairSide };
const PAIRS = 'pm-pairs', PICKER = 'pm-picker';
const isSide = (v: any) => !!v && ['workspaceId', 'documentId', 'revisionId', 'path'].every(key => typeof v[key] === 'string');
const recentPairs = () => { const list = stored<any>(PAIRS, []); return (Array.isArray(list) ? list.filter(p => p && isSide(p.left) && isSide(p.right)) : []) as RecentPair[]; };
const pairKey = (p: RecentPair) => [p.left, p.right].map(s => `${s.documentId}/${s.revisionId}`).join(' ');

function Splitter() {
  const { L, split } = useUi(), bar = useRef<HTMLDivElement>(null), drag = useRef<{ y: number; height: number; zoom: number } | null>(null);
  const top = () => (bar.current!.closest('.pair')!.querySelector('.sides') as HTMLElement);
  function size(height: number, save: boolean) {
    const pair = bar.current!.closest('.pair') as HTMLElement, next = Math.round(Math.max(150, Math.min(pair.clientHeight - 260, height)));
    pair.style.setProperty('--top', `${next}px`); if (save) setSettings({ split: next });
  }
  const at = (e: React.PointerEvent) => drag.current!.height + (e.clientY - drag.current!.y) / drag.current!.zoom;
  return <div ref={bar} className="splitter" role="separator" tabIndex={0} aria-orientation="horizontal" aria-valuemin={150} aria-valuenow={split || undefined} title={L('Kéo để đổi chiều cao, bấm đúp để về mặc định', 'Drag to change the height, double-click to reset')} aria-label={L('Chiều cao khung chọn file', 'Height of the file picker')}
    onFocus={e => { e.currentTarget.setAttribute('aria-valuenow', String(top().offsetHeight)); e.currentTarget.setAttribute('aria-valuemax', String(Math.max(150, (e.currentTarget.closest('.pair') as HTMLElement).clientHeight - 260))); }}
    onPointerDown={e => { const box = top(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, height: box.offsetHeight, zoom: box.getBoundingClientRect().height / box.offsetHeight }; }}
    onPointerMove={e => { if (drag.current) size(at(e), false); }} onPointerUp={e => { if (drag.current) { const height = at(e), moved = e.clientY !== drag.current.y; drag.current = null; if (moved) size(height, true); } }}
    onPointerCancel={() => { drag.current = null; }} onDoubleClick={() => setSettings({ split: DEFAULTS.split })}
    onKeyDown={e => { const step = { ArrowUp: -24, ArrowDown: 24 }[e.key]; if (step) { e.preventDefault(); size(top().offsetHeight + step, true); } }} />;
}

export default function ComparisonPanel({ selection, setSelection, documents, folder, load, onLoaded, onFact, workspaceId, onRecorded, openLog, created }: {
  workspaceId: string; onRecorded: (change: RecordedChange) => void; openLog: (workspaceId: string) => void;
  selection: ComparisonSelection; setSelection: React.Dispatch<React.SetStateAction<ComparisonSelection>>;
  /** Files of every folder read so far, and a way to read the folders of an older pair. */
  documents: WorkspaceDocument[]; folder: (workspaceId: string) => string; load: (workspaceIds: string[]) => Promise<WorkspaceDocument[]>;
  /** A file the app just made, such as a set of behaviour tests, to open for writing. */
  created?: (workspaceId: string, id: string) => Promise<void>;
  onLoaded: (result: DocumentComparison) => void; onFact: (diff?: OperationRequest['diff']) => void;
}) {
  const { L, say, when, n, adv } = useUi();
  const [recorded, setRecorded] = useState('');
  const [histories, setHistories] = useState<Record<string, Revision[]>>({});
  const [result, setResult] = useState<DocumentComparison | null>(null);
  useEffect(() => setPluginContext({ comparison: result || undefined }), [result]);
  const [error, setError] = useState<Message>('');
  const [stale, setStale] = useState(false);
  const [comparing, setComparing] = useState(false);
  // picking: the file picker stays open over a result. The choice is kept: who picks often keeps it open.
  const [picking, setPicking] = useState(() => stored<string>(PICKER, '') === 'open'), [over, setOver] = useState<SideName | ''>(''), [pairs, setPairs] = useState(recentPairs);
  const generation = useRef(0), opening = useRef(0);
  const file = (side: SideName) => documents.find(d => d.id === selection[side].documentId);
  // Only a change to one of the two files matters here; opening another folder must not disturb a comparison.
  const state = SIDES.map(side => { const doc = file(side); return doc ? `${doc.currentHash} ${doc.missing} ${doc.relativePath}` : ''; }).join('|');
  useEffect(() => {
    onFact(undefined); generation.current++; opening.current++; setResult(null); setError(''); setStale(false); setComparing(false); setRecorded('');
  }, [selection.left, selection.right]);
  useEffect(() => {
    generation.current++; setComparing(false);
  }, [state]);
  useEffect(() => {
    if (result && [result.left, result.right].some(source => {
      if (source.kind !== 'current') return false;
      const doc = documents.find(d => d.id === source.documentId);
      return !doc || !!doc.missing || doc.currentHash !== source.contentHash || doc.relativePath !== source.relativePath;
    })) { setStale(true); setResult(null); onFact(undefined); }
  }, [state, result]);
  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set([selection.left.documentId, selection.right.documentId].filter(Boolean))];
    void Promise.all(ids.map(async id => [id, await api<Revision[]>(`/documents/${id}/revisions`)] as const))
      .then(entries => { if (!cancelled) setHistories(Object.fromEntries(entries)); })
      .catch(e => { if (!cancelled) setError(toMessage(e)); });
    return () => { cancelled = true; };
  }, [selection.left.documentId, selection.right.documentId, state]);
  // After the effects above, which clear the previous result.
  useEffect(() => { if (selection.run) void compare(); }, [selection.run]);
  useEffect(() => () => { generation.current++; }, []);
  function changeSide(side: SideName, value: ComparisonSide) {
    generation.current++;
    setSelection(previous => ({ ...previous, [side]: value }));
  }
  async function compare() {
    onFact(undefined);
    const token = ++generation.current;
    setComparing(true); setError(''); setResult(null); setStale(false); setRecorded('');
    const source = (side: ComparisonSide): ComparisonSource => !side.documentId ? { kind: 'text', text: side.text } : side.revisionId
      ? { kind: 'revision', revisionId: side.revisionId } : { kind: 'current', documentId: side.documentId };
    try {
      const data = await api<DocumentComparison>('/diff', { left: source(selection.left), right: source(selection.right) });
      if (token !== generation.current) return;
      onLoaded(data); setResult(data);
      const side = (s: DocumentComparison['left']): PairSide => ({ workspaceId: documents.find(d => d.id === s.documentId)?.workspaceId || '', documentId: s.documentId, revisionId: s.revisionId || '', path: s.relativePath });
      const pair = { left: side(data.left), right: side(data.right) };
      if (pair.left.workspaceId && pair.right.workspaceId) { const next = [pair, ...recentPairs().filter(p => pairKey(p) !== pairKey(pair))].slice(0, 8); keep(PAIRS, next); setPairs(next); }
    } catch (e) { if (token === generation.current) setError(toMessage(e)); }
    finally { if (token === generation.current) setComparing(false); }
  }
  async function openPair(pair: RecentPair) {
    const token = ++opening.current; setError('');
    try {
      const known = await load([...new Set([pair.left.workspaceId, pair.right.workspaceId])]);
      // A folder can take a while; a choice made meanwhile wins.
      if (token !== opening.current) return;
      const lost = [pair.left, pair.right].find(s => !known.some(d => d.id === s.documentId));
      if (lost) { setError([`Không còn thấy ${lost.path}.`, `${lost.path} is no longer there.`]); return; }
      setSelection(previous => complete({ ...previous, candidates: [...new Set([pair.left.documentId, pair.right.documentId])],
        left: { ...previous.left, documentId: pair.left.documentId, revisionId: pair.left.revisionId }, right: { ...previous.right, documentId: pair.right.documentId, revisionId: pair.right.revisionId } }));
    } catch (e) { if (token === opening.current) setError(toMessage(e)); }
  }
  const filled = (side: ComparisonSide) => !!side.documentId || !!side.text.trim(), ready = filled(selection.left) && filled(selection.right);
  const pasted = !!result && [result.left, result.right].some(s => s.kind === 'text');
  const source = (s: DocumentComparison['left']): ComparisonSource => s.kind === 'text' ? { kind: 'text', text: selection[s === result?.left ? 'left' : 'right'].text } : s.kind === 'current' ? { kind: 'current', documentId: s.documentId } : { kind: 'revision', revisionId: s.revisionId! };
  const owner = (documentId: string) => documents.find(d => d.id === documentId)?.workspaceId || '';
  const record = (data: DocumentComparison) => {
    const token = generation.current; setComparing(true); setError('');
    void api<RecordedChange>('/changes', { workspaceId: owner(data.right.documentId), left: source(data.left), right: source(data.right), leftHash: data.left.contentHash, rightHash: data.right.contentHash })
      .then(change => { if (token === generation.current) { onRecorded(change); setRecorded(change.workspaceId); } })
      .catch(e => { if (token === generation.current) setError(toMessage(e)); })
      .finally(() => { if (token === generation.current) setComparing(false); });
  };
  const apart = (a: string, b: string) => a !== b, pairName = (p: RecentPair) => (['left', 'right'] as const).map(side => `${apart(p.left.workspaceId, p.right.workspaceId) ? `${folder(p[side].workspaceId)} › ` : ''}${p[side].path}`).join(' → ');
  const across = !!result && !pasted && apart(owner(result.left.documentId), owner(result.right.documentId));
  const heads = result && [result.left, result.right].map((s, i) => <React.Fragment key={i}>
    <p title={s.relativePath || undefined}>{s.kind === 'text' ? L('Văn bản dán', 'Pasted text') : `${across ? `${folder(owner(s.documentId))} › ` : ''}${s.relativePath}`}</p>
    {adv && <p className="tech" title={s.contentHash}>{s.kind === 'text' ? '' : `${s.kind === 'current' ? 'CURRENT' : `revision ${s.revisionId}`} · ${s.type} · `} SHA-256 {s.contentHash}</p>}
  </React.Fragment>) as [React.ReactNode, React.ReactNode] | null;
  const diff = result && { left: source(result.left), right: source(result.right), leftHash: result.left.contentHash, rightHash: result.right.contentHash };
  const actions = result && <>
    {!pasted && (recorded ? <><span role="status">{L('Đã ghi thay đổi.', 'Change recorded.')}{across && ` ${L('Nằm ở thư mục', 'It is in folder')} ${folder(recorded)}.`}</span><button onClick={() => openLog(recorded)}>{L('Mở Nhật ký', 'Open Changelog')}</button></>
      : <button disabled={comparing || !result.facts.length} onClick={() => record(result)}>{L('Ghi Change', 'Record change')}</button>)}
  </>;
  const swap = () => { generation.current++; const again = !!result; setSelection(previous => ({ ...previous, left: previous.right, right: previous.left, run: previous.run + (again ? 1 : 0) })); };
  const strip = result && <div className="box strip" data-folded={!picking || undefined} aria-label={L('Cặp đang so', 'The pair being compared')} role="group">
    {[result.left, result.right].map((s, i) => <React.Fragment key={i}>{i === 1 && <button onClick={swap} title={L('Đổi A/B', 'Swap A/B')}>⇄ {L('Đổi', 'Swap')}</button>}
      <div><b>{i ? 'B' : 'A'}</b><span><strong title={s.relativePath || undefined}>{s.kind === 'text' ? L('Văn bản dán', 'Pasted text') : s.relativePath.split(/[\\/]/).at(-1)}</strong>
        <small>{s.kind === 'text' ? '' : `${folder(owner(s.documentId))}${s.kind === 'revision' ? ` · ${L('bản lưu', 'revision')} ${s.revisionId!.slice(0, 8)}` : ''}`}</small></span></div></React.Fragment>)}
    <button aria-expanded={picking} onClick={() => { setPicking(!picking); keep(PICKER, picking ? 'folded' : 'open'); }}>{picking ? L('Thu gọn khung chọn', 'Fold the picker') : L('Chọn file khác', 'Pick other files')}</button>
  </div>;
  // The pair strip, the file list, the two sides, the splitter and the result are cells of one grid (.work.pair).
  return <section aria-label={L('So sánh tài liệu', 'Compare documents')}>
    {strip}
    <div className="sides">
      {SIDES.map(side => {
        const value = selection[side], label = LABEL[side], doc = file(side);
        return <div key={side} className="box side" data-side={label} data-over={over === side || undefined}
          onDragOver={e => { if (e.dataTransfer.types.includes(FILE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(side); } }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(''); }}
          onDrop={e => { const id = e.dataTransfer.getData(FILE_DRAG); if (id) { e.preventDefault(); setOver(''); setSelection(previous => put(previous, side, id)); } }}>
          <div className="name"><b>{label}</b><select aria-label={`${L('Tài liệu', 'Document')} ${label}`} value={value.documentId}
            onChange={e => changeSide(side, { ...value, documentId: e.target.value, revisionId: '' })}>
            <option value="">{L('Văn bản dán', 'Pasted text')}</option>
            {documents.filter(d => selection.candidates.includes(d.id)).map(d => <option key={d.id} value={d.id}>{d.relativePath} · {folder(d.workspaceId)}{d.missing ? L(' (đã mất file)', ' (file missing)') : ''}</option>)}
          </select></div>
          {value.documentId ? <div className="picked">
            <strong>{doc?.relativePath}</strong><span>{L('Thư mục', 'Folder')}: {doc && folder(doc.workspaceId)}</span>
            {adv || value.revisionId ? <select aria-label={`${L('Nguồn', 'Source')} ${label}`} value={value.revisionId}
              onChange={e => changeSide(side, { ...value, revisionId: e.target.value })}>
              <option value="">{L('CURRENT · file trên đĩa', 'CURRENT · file on disk')}</option>
              {(histories[value.documentId] || []).map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {when(r.observedAt)} · {r.id.slice(0, 8)}</option>)}
            </select> : <span>{L('Bản đang lưu trên đĩa', 'The version saved on disk')}</span>}
          </div> : <textarea aria-label={`${L('Văn bản dán', 'Pasted text')} ${label}`} spellCheck={false} value={value.text} onChange={e => changeSide(side, { ...value, text: e.target.value })}
            placeholder={L('Kéo file vào đây, tích ô bên trái, hoặc dán prompt từ bất cứ đâu.', 'Drag a file here, tick one on the left, or paste a prompt from anywhere.')} />}
        </div>;
      })}
      <div className="row">
        <button className="go" disabled={comparing || !ready} onClick={() => void compare()}>{comparing ? L('Đang so sánh…', 'Comparing…') : L('So sánh A/B', 'Compare A/B')}</button>
        <button disabled={!ready} onClick={swap}>{L('Đổi A/B', 'Swap A/B')}</button>
        {!!pairs.length && <select aria-label={L('Cặp gần đây', 'Recent pairs')} value="" onChange={e => { const pair = pairs.find(p => pairKey(p) === e.target.value); if (pair) void openPair(pair); }}>
          <option value="">{L('Cặp gần đây', 'Recent pairs')} ({n(pairs.length)})</option>{pairs.map(p => <option key={pairKey(p)} value={pairKey(p)}>{pairName(p)}</option>)}</select>}
      </div>
    </div>
    <Splitter />
    <div className="box result">
      {stale && <p role="status" className="note">{L('Nguồn CURRENT đã thay đổi hoặc mất file. Hãy so sánh lại để nạp dữ liệu mới.', 'The CURRENT source changed or its file is gone. Compare again to load the new data.')}</p>}
      {error && <p role="alert" className="note bad">{say(error)}</p>}
      {!result || !diff || !heads ? <div className="pad">
        <p>{ready ? L('Bấm So sánh A/B để xem thay đổi ở đây.', 'Press Compare A/B to see the changes here.') : L('Chọn đủ hai bản để so sánh. Hai file có thể nằm ở hai thư mục khác nhau.', 'Pick two versions to compare. The two files may come from different folders.')} <small>{L(`Đã chọn ${n(selection.candidates.length)} file.`, `${n(selection.candidates.length)} ${selection.candidates.length === 1 ? 'file' : 'files'} selected.`)} {L('File được đọc từ đĩa, không dùng bản nháp chưa lưu.', 'Files are read from disk, not from your unsaved draft.')}</small></p>
        {!!pairs.length && !comparing && <div className="recent"><strong>{L('Cặp gần đây', 'Recent pairs')}</strong>{pairs.slice(0, 5).map(p => <button key={pairKey(p)} onClick={() => void openPair(p)}>{pairName(p)}</button>)}</div>}
      </div> : <CompareDashboard key={`${result.left.contentHash} ${result.right.contentHash}`} result={result} diff={diff} workspaceId={workspaceId} heads={heads} record={actions} documents={documents} created={created}
        whole={<PhysicalDiff diff={result} onUse={adv ? () => setSettings({ tab: 'audit' }) : undefined} onFact={id => onFact({ ...diff, factIds: [id] })} heads={heads} actions={<></>} />} />}
    </div>
  </section>;
}
