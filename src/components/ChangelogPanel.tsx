import React, { useEffect, useRef, useState } from 'react';
import type { AIIntegrationState } from '../types';
import type { WorkspaceDocument } from '../workspace-types';
import type { ChangelogEntry, RecordedChange, ChangeEvidence, RuntimeVerification } from '../changelog-types';
import { entryMarkdown, runtimeLabels, runtimeSummary, structureSummary } from '../verification';
import { copyText } from './clipboard';

async function api<T>(route: string, body?: unknown, method = 'POST'): Promise<T> {
  const res = await fetch(`/api/local${route}`, body === undefined ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`); return data;
}
const label = (c: RecordedChange) => `${c.left.relativePath} → ${c.right.relativePath} · ${c.observedAt}`;
function Evidence({ evidence }: { evidence: ChangeEvidence }) {
  const c = evidence.change;
  return <details className="border p-2"><summary>Xem evidence · {label(c)}{!evidence.available ? ' · Evidence unavailable' : ''}</summary>
    <p>Ghi nhận Change: {c.observedAt}</p>
    {[c.left, c.right].map((s, i) => <p key={i} className="text-xs break-all">{i ? 'B' : 'A'}: {s.relativePath} · {s.kind === 'current' ? 'CURRENT đã đóng băng' : `revision ${s.revisionId}`} · tài liệu {s.documentId} · SHA-256 {s.contentHash} · revision quan sát {s.revisionObservedAt} · snapshot revision {s.snapshotRevisionId}</p>)}
    {evidence.stats && [evidence.stats.left, evidence.stats.right].map((s, i) => <p key={i} className="text-xs break-all">Kiểm tra cấu trúc {i ? 'B' : 'A'}: {structureSummary(s)}</p>)}
    {evidence.error && <p role="status">{evidence.error}</p>}
    {evidence.comparison?.facts.map(f => <div key={f.id} className="my-2"><strong>{f.id} · {f.type} · A {f.oldRange ? `${f.oldRange.start}–${f.oldRange.end}` : '∅'} / B {f.newRange ? `${f.newRange.start}–${f.newRange.end}` : '∅'}</strong>
      <div className="grid grid-cols-2 gap-2 font-mono text-sm">{[false, true].map(after => <pre key={String(after)} className="whitespace-pre-wrap break-all max-h-64 overflow-auto">{evidence.comparison!.rows.filter(r => r.factId === f.id && (after ? r.newLine : r.oldLine) !== undefined).map(r => after ? r.newText : r.oldText).join('\n')}</pre>)}</div>
    </div>)}
  </details>;
}
function Entry({ entry, update, attach, selected }: { entry: ChangelogEntry; update: (body: unknown) => Promise<void>; attach: () => Promise<void>; selected: number }) {
  const [text, setText] = useState(entry.text), [date, setDate] = useState(entry.metadata.proposedHistoricalDate?.value || ''), [basis, setBasis] = useState(entry.metadata.proposedHistoricalDate?.basis || ''), [uncertainty, setUncertainty] = useState(entry.metadata.proposedHistoricalDate?.uncertainty || '');
  const [runtime, setRuntime] = useState<RuntimeVerification>(entry.metadata.runtime || { status: 'not-run', note: '' }), [copied, setCopied] = useState('');
  useEffect(() => { setRuntime(entry.metadata.runtime || { status: 'not-run', note: '' }); setCopied(''); }, [entry]);
  useEffect(() => { setText(entry.text); setDate(entry.metadata.proposedHistoricalDate?.value || ''); setBasis(entry.metadata.proposedHistoricalDate?.basis || ''); setUncertainty(entry.metadata.proposedHistoricalDate?.uncertainty || ''); }, [entry]);
  const editable = entry.status === 'proposed';
  const patch = (status: ChangelogEntry['status']) => update({ text, status, ...(runtime.status !== 'not-run' || entry.metadata.runtime ? { runtime } : {}), ...(date !== (entry.metadata.proposedHistoricalDate?.value || '') || basis !== (entry.metadata.proposedHistoricalDate?.basis || '') || uncertainty !== (entry.metadata.proposedHistoricalDate?.uncertainty || '') ? { proposedHistoricalDate: date ? { value: date, basis, uncertainty } : null } : {}) });
  return <article data-testid="changelog-entry" className="border rounded p-3 my-2 space-y-2">
    <p><strong>{entry.status}</strong> · nguồn {entry.origin}</p>
    <p className="text-xs">Tạo Entry: {entry.entryCreatedAt} · Chấp nhận lần gần nhất: {entry.acceptedAt || 'chưa chấp nhận'}</p>
    <textarea aria-label="Nội dung Entry" className="border w-full p-2" readOnly={!editable} value={text} onChange={e => setText(e.target.value)} />
    <fieldset className="border p-2" disabled={!editable}><legend className="text-sm font-bold">Ranh giới kiểm chứng</legend>
      <label>Hành vi của model <select aria-label="Kiểm chứng hành vi" value={runtime.status} onChange={e => setRuntime({ ...runtime, status: e.target.value as RuntimeVerification['status'] })}>
        {Object.entries(runtimeLabels).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>
      {runtime.status !== 'not-run' && <label className="block">Môi trường, cách thử và kết quả <textarea aria-label="Ghi chú kiểm chứng hành vi" className="border w-full p-2" maxLength={4000} value={runtime.note} onChange={e => setRuntime({ ...runtime, note: e.target.value })} /></label>}
      <p className="text-xs">{runtimeSummary(entry.metadata.runtime)} Phần cấu trúc được đo từ snapshot, xem trong evidence.</p>
    </fieldset>
    <button type="button" onClick={() => void copyText(entryMarkdown(entry)).then(() => setCopied('Đã sao chép bản đã lưu của Entry.'), e => setCopied(e.message))}>Sao chép Markdown</button>
    {copied && <span role="status" className="text-xs">{copied}</span>}
    <p className="text-xs">Ngày lịch sử: chưa xác minh. Ngày đề xuất luôn là đề xuất, kể cả khi Entry được chấp nhận.</p>
    <label>Ngày đề xuất <input aria-label="Ngày đề xuất" type="date" disabled={!editable} value={date} onChange={e => setDate(e.target.value)} /></label>
    <label>Căn cứ ngày <input aria-label="Căn cứ ngày" disabled={!editable} value={basis} onChange={e => setBasis(e.target.value)} /></label>
    <label>Độ bất định <input aria-label="Độ bất định ngày" disabled={!editable} value={uncertainty} onChange={e => setUncertainty(e.target.value)} /></label>
    {entry.metadata.proposedHistoricalDate && <p>Ngày đề xuất: {entry.metadata.proposedHistoricalDate.value} · nguồn {entry.metadata.proposedHistoricalDate.source} · proposed / chưa xác minh</p>}
    {entry.metadata.generation && <details><summary>Nguồn đề xuất LLM và bản gốc</summary><p>{entry.metadata.generation.provider} · model yêu cầu {entry.metadata.generation.requestedModel} · model trả về {entry.metadata.generation.actualModel || 'không rõ'} · {entry.metadata.generation.generatedAt}</p><pre className="whitespace-pre-wrap">{entry.metadata.generation.originalText}</pre><p>{entry.metadata.rationale}</p>{entry.metadata.uncertainties?.map((u, i) => <p key={i}>{u}</p>)}</details>}
    {entry.evidence.map(e => <Evidence key={e.change.id} evidence={e} />)}
    {editable && <div className="flex gap-3"><button onClick={() => void patch('proposed')}>Lưu chỉnh sửa Entry</button><button onClick={() => void patch('accepted')}>Chấp nhận Entry</button><button onClick={() => void patch('rejected')}>Từ chối Entry</button><button disabled={!selected} onClick={() => void attach()}>Gắn Change đã chọn</button></div>}
    {entry.status === 'accepted' && <button onClick={() => { if (window.confirm('Mở lại Entry thành proposed để chỉnh sửa? Entry sẽ cần được chấp nhận lại.')) void update({ reopen: true }); }}>Mở lại để sửa Entry</button>}
  </article>;
}
export default function ChangelogPanel({ workspaceId, documents, recorded }: { workspaceId: string; documents: WorkspaceDocument[]; recorded: RecordedChange | null }) {
  const [changes, setChanges] = useState<RecordedChange[]>([]), [entries, setEntries] = useState<ChangelogEntry[]>([]), [selected, setSelected] = useState<string[]>([]);
  const [document, setDocument] = useState(''), [status, setStatus] = useState(''), [text, setText] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} }), [provider, setProvider] = useState(''), [model, setModel] = useState(''), [instruction, setInstruction] = useState('');
  const generation = useRef(0);
  const query = `?workspaceId=${encodeURIComponent(workspaceId)}`;
  async function load() {
    const [c, e] = await Promise.all([api<RecordedChange[]>('/changes' + query), api<ChangelogEntry[]>('/changelog/entries' + query)]); setChanges(c); setEntries(e);
  }
  useEffect(() => { if (workspaceId) void load().catch(e => setError(e.message)); }, [workspaceId, recorded]);
  useEffect(() => { if (recorded?.workspaceId === workspaceId) setSelected([recorded.id]); }, [recorded]);
  useEffect(() => { void fetch('/api/ai/state').then(r => { if (!r.ok) throw new Error('Không đọc được cấu hình provider.'); return r.json(); }).then(setProviders).catch(e => setError(e.message)); }, []);
  useEffect(() => () => { generation.current++; }, []);
  function invalidate() { generation.current++; setBusy(false); }
  async function perform(action: () => Promise<unknown>, proposal = false) {
    const token = ++generation.current; setBusy(true); setError('');
    try { await action(); if (token === generation.current) { await load(); if (!proposal) setText(''); } }
    catch (e) { if (token === generation.current) setError((e as Error).message); }
    finally { if (token === generation.current) setBusy(false); }
  }
  const match = (c: RecordedChange) => !document || [c.left.documentId, c.right.documentId].includes(document);
  if (!workspaceId) return null;
  return <details id="changelog-panel" open={!!recorded} className="border rounded p-3 my-3"><summary className="font-bold">Changelog</summary><section aria-label="Changelog" className="space-y-2">
    <p className="text-xs">Thứ tự: thời điểm tạo Entry giảm dần; ngày lịch sử đề xuất không dùng để sắp xếp. Chọn nhiều Change để ghi một Entry cho nhiều tài liệu.</p>
    <label>Tài liệu <select aria-label="Lọc tài liệu changelog" value={document} onChange={e => setDocument(e.target.value)}><option value="">Tất cả tài liệu</option>{documents.map(d => <option key={d.id} value={d.id}>{d.relativePath}</option>)}</select></label>
    <label>Trạng thái <select aria-label="Lọc trạng thái changelog" value={status} onChange={e => setStatus(e.target.value)}><option value="">Tất cả trạng thái</option>{['proposed','accepted','rejected'].map(s => <option key={s}>{s}</option>)}</select></label>
    <button disabled={busy} onClick={() => void perform(load)}>Tải lại changelog</button>
    <h3>Change đã ghi ({changes.length})</h3>
    {changes.filter(match).map(c => <label key={c.id} className="block text-sm"><input type="checkbox" aria-label={`Chọn Change ${c.id}`} checked={selected.includes(c.id)} onChange={e => { invalidate(); setSelected(previous => e.target.checked ? [...previous, c.id] : previous.filter(id => id !== c.id)); }} />{label(c)}</label>)}
    <textarea aria-label="Entry thủ công" className="border w-full p-2" value={text} onChange={e => setText(e.target.value)} placeholder="Mô tả thay đổi dựa trên evidence đã chọn" />
    <button disabled={busy || !selected.length || !text.trim()} onClick={() => void perform(() => api('/changelog/entries', { workspaceId, text, changeIds: selected }))}>Tạo Entry thủ công</button>
    <details><summary>Đề xuất changelog bằng LLM</summary>
      <p>Không tự chấp nhận. Không có khóa API vẫn dùng đầy đủ luồng thủ công.</p>
      <label>Provider <select aria-label="Provider changelog" value={provider} onChange={e => { invalidate(); setProvider(e.target.value); setModel(providers.providers[e.target.value]?.defaultModel || ''); }}><option value="">Chọn provider</option>{Object.entries(providers.providers).filter(([, p]) => p.enabled).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</select></label>
      <label>Model <input aria-label="Model changelog" value={model} onChange={e => { invalidate(); setModel(e.target.value); }} /></label>
      <label>Yêu cầu thêm <input aria-label="Yêu cầu changelog" maxLength={4000} value={instruction} onChange={e => { invalidate(); setInstruction(e.target.value); }} /></label>
      <button disabled={busy || !selected.length || !provider || !model} onClick={() => void perform(() => api('/changelog/propose', { workspaceId, changeIds: [...selected], provider, model, userRequest: instruction }), true)}>Tạo đề xuất Entry</button>
    </details>
    {error && <p role="alert">{error}</p>}
    <fieldset disabled={busy}>{entries.filter(e => (!status || e.status === status) && e.evidence.some(ev => match(ev.change))).map(e => <Entry key={e.id} entry={e} selected={selected.length} update={body => perform(() => api(`/changelog/entries/${e.id}`, { ...body as object, workspaceId }, 'PATCH'))} attach={() => perform(() => api(`/changelog/entries/${e.id}/evidence`, { workspaceId, changeIds: selected }))} />)}</fieldset>
  </section></details>;
}
