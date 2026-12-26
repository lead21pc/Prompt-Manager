import React, { useEffect, useRef, useState } from 'react';
import type { OpenDocument, WorkspaceDocument } from '../workspace-types';
import type { AIIntegrationState } from '../types';
import type { TextSelection, OperationRequest, OperationResponse, LlmOperation, AuditClass, AuditFinding } from '../operation-types';

export async function operationApi<T>(route: string, body: unknown): Promise<T> {
  const response = await fetch(`/api/local/llm-operation${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
const classLabels: Record<AuditClass, string> = { 'rule-conflict': 'Xung đột quy tắc', 'wording-regression': 'Mất bảo đảm trong câu chữ', 'regression-risk': 'Rủi ro hồi quy',
  tradeoff: 'Đánh đổi có chủ đích', compression: 'Nén giữ nghĩa', ambiguity: 'Mơ hồ', 'format-only': 'Chỉ định dạng', unclassified: 'Chưa phân loại' };
function AuditFindings({ findings }: { findings: AuditFinding[] }) {
  return <div data-testid="operation-output" className="space-y-2">
    <strong>Audit trên câu chữ, chưa kiểm chứng hành vi của model.</strong>
    {!findings.length && <p>Model không nêu phát hiện nào. Điều này không chứng minh instruction không có lỗi.</p>}
    {findings.map((f, i) => <article key={i} data-testid="audit-finding" className="border p-2">
      <p><strong>{classLabels[f.classification]}</strong> · {f.finding}</p>
      <blockquote className="border-l-4 pl-2 my-1 whitespace-pre-wrap">{f.evidence}{f.secondQuote && <><br />⟷ {f.secondQuote}</>}</blockquote>
      {!f.quoteVerified && <p role="status" className="text-amber-800">Trích dẫn không khớp nguyên văn nguồn đã gửi; hãy tự đối chiếu trước khi tin phát hiện này.</p>}
      <dl className="text-sm">{([['Hệ quả', f.impact], ['Quy tắc đang phụ trách', f.owner], ['Sửa nhỏ nhất', f.smallestFix], ['Phép thử', f.regressionTest], ['Chưa chắc', f.uncertainty]] as const)
        .filter(([, value]) => value).map(([name, value]) => <div key={name}><dt className="inline font-bold">{name}: </dt><dd className="inline whitespace-pre-wrap">{value}</dd></div>)}</dl>
    </article>)}
  </div>;
}
export default function OperationPanel({ workspaceId, pending, diff, documents, opened, draft, apply }: {
  workspaceId: string; pending: TextSelection | null; diff: OperationRequest['diff']; documents: WorkspaceDocument[];
  opened: OpenDocument | null; draft: string | undefined; apply: (text: string) => void;
}) {
  const [selections, setSelections] = useState<TextSelection[]>([]);
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} });
  const [provider, setProvider] = useState(''), [model, setModel] = useState('');
  const [operation, setOperation] = useState<LlmOperation>('explain');
  const [userRequest, setUserRequest] = useState(''), [fullDocument, setFullDocument] = useState(false);
  const [useDiff, setUseDiff] = useState(false), [busy, setBusy] = useState(false), [preview, setPreview] = useState(false);
  const [response, setResponse] = useState<OperationResponse | null>(null), [error, setError] = useState('');
  const requestRef = useRef<OperationRequest | null>(null), generation = useRef(0);
  const live = useRef({ opened, draft, selections }); live.current = { opened, draft, selections };
  function reset() { generation.current++; setResponse(null); setPreview(false); setBusy(false); setError(''); }
  async function loadProviders() {
    try {
      const res = await fetch('/api/ai/state'); if (!res.ok) throw new Error('Không đọc được cấu hình provider.');
      const state: AIIntegrationState = await res.json(); setProviders(state);
      if (!provider) { const first = Object.entries(state.providers).find(([, p]) => p.enabled); if (first) { setProvider(first[0]); setModel(first[1].defaultModel); } }
    } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { void loadProviders(); }, []);
  useEffect(() => { reset(); setSelections([]); setUseDiff(false); }, [workspaceId]);
  useEffect(() => { reset(); }, [selections, documents, draft, diff, operation, provider, model, userRequest, fullDocument, useDiff]);
  useEffect(() => () => { generation.current++; }, []);
  function stale(s: TextSelection) {
    const doc = documents.find(d => d.id === s.documentId);
    if (!doc) return true;
    if (s.source.kind === 'revision') return false;
    return !!doc.missing || doc.currentHash !== s.contentHash || (opened?.document.id === s.documentId && (opened.hash !== s.contentHash || draft !== opened.content.replace(/\r\n/g, '\n')));
  }
  function keep(index?: number) {
    if (!pending || stale(pending)) { setError('Hãy chọn lại một đoạn từ nguồn đã lưu, còn hiệu lực.'); return; }
    reset();
    setSelections(previous => index === undefined ? previous.length < 2 ? [...previous, pending] : previous : previous.map((s, i) => i === index ? pending : s));
  }
  async function run() {
    const token = ++generation.current;
    const request: OperationRequest = { contractVersion: 'm2-v1', workspaceId, operation, selections,
      ...(useDiff && diff ? { diff } : {}), provider, model, userRequest, fullDocument };
    setBusy(true); setError(''); setResponse(null); setPreview(false); requestRef.current = request;
    try { const data = await operationApi<OperationResponse>('', request); if (token === generation.current) setResponse(data); }
    catch (e) { if (token === generation.current) setError((e as Error).message); }
    finally { if (token === generation.current) setBusy(false); }
  }
  const replacement = response?.result?.operation === 'improve' ? response.result.replacement : undefined;
  const target = response?.selections[0];
  const canApply = replacement !== undefined && target?.source.kind === 'current' && opened?.document.id === target.documentId && !stale(target);
  async function applyReplacement() {
    if (!canApply || !target || !requestRef.current) return;
    const token = generation.current;
    try {
      await operationApi('/validate', requestRef.current);
      const current = live.current;
      if (token !== generation.current || current.opened?.document.id !== target.documentId || current.opened.hash !== target.contentHash ||
        current.draft !== current.opened.content.replace(/\r\n/g, '\n') || current.draft.slice(target.range.start, target.range.end) !== target.selectedText) throw new Error('Nguồn đã cũ; hãy chọn và chạy lại.');
      apply(current.draft.slice(0, target.range.start) + replacement + current.draft.slice(target.range.end)); reset();
    } catch (e) { setError((e as Error).message); }
  }
  return <section aria-label="Thao tác LLM" className="border rounded p-3 my-3 space-y-2">
    <h2 className="font-bold">Thao tác LLM trên vùng chọn</h2>
    <p className="text-xs">Chọn đoạn trong editor hoặc snapshot rồi giữ vùng chọn. CURRENT dùng bản đã lưu; offset UTF-16 trên văn bản LF. Improve thay vùng A, dùng B làm tham chiếu.</p>
    <button disabled={!pending || selections.length >= 2} onClick={() => keep()}>Giữ vùng chọn</button>
    {selections.map((s, i) => <div key={i} data-testid={`selection-${i}`} className="border p-2">
      <strong>Vùng chọn {i === 0 ? 'A' : 'B'}</strong> · {documents.find(d => d.id === s.documentId)?.relativePath} · {s.source.kind === 'current' ? 'CURRENT' : `revision ${s.source.revisionId}`} · {s.range.start}–{s.range.end}
      <p className="text-xs break-all">SHA-256 {s.contentHash}</p>
      {stale(s) && <p role="status">Vùng chọn đã cũ; hãy chọn lại.</p>}
      <pre className="whitespace-pre-wrap max-h-24 overflow-auto">{s.selectedText.slice(0, 300)}{s.selectedText.length > 300 ? '…' : ''}</pre>
      <button onClick={() => { reset(); setSelections(previous => previous.filter((_, j) => i !== j)); }}>Xóa {i === 0 ? 'A' : 'B'}</button>
      <button disabled={!pending} onClick={() => keep(i)}>Thay {i === 0 ? 'A' : 'B'}</button>
    </div>)}
    <button aria-pressed={useDiff} disabled={!diff} onClick={() => setUseDiff(!useDiff)}>Dùng vùng thay đổi đang chọn{diff ? ` (${diff.factIds.join(', ')})` : ''}</button>
    <button aria-pressed={fullDocument} onClick={() => setFullDocument(!fullDocument)}>Gửi toàn tài liệu của vùng chọn (giới hạn kích thước)</button>
    <div className="flex flex-wrap gap-2">
      <label>Thao tác <select aria-label="Thao tác LLM" value={operation} onChange={e => setOperation(e.target.value as LlmOperation)}>{['explain','audit','improve','predict'].map(o => <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}</select></label>
      <label>Provider <select aria-label="Provider thao tác" value={provider} onChange={e => { setProvider(e.target.value); setModel(providers.providers[e.target.value]?.defaultModel || ''); }}><option value="">Chọn provider</option>{Object.entries(providers.providers).map(([id, p]) => <option key={id} value={id}>{p.name || id}{!p.enabled ? ' (đã tắt)' : ''}</option>)}</select></label>
      <label>Model <input aria-label="Model thao tác" value={model} onChange={e => setModel(e.target.value)} /></label>
      <button onClick={() => void loadProviders()}>Nạp cấu hình provider</button>
    </div>
    <label className="block">Yêu cầu bổ sung<textarea aria-label="Yêu cầu bổ sung" className="border w-full" maxLength={4000} value={userRequest} onChange={e => setUserRequest(e.target.value)} /></label>
    <button disabled={busy || !provider || !model || (!selections.length && !(useDiff && diff)) || selections.some(stale)} onClick={() => void run()}>{busy ? 'Đang gọi model…' : 'Chạy thao tác'}</button>
    <button onClick={() => { reset(); }}>Xóa kết quả</button>
    {error && <p role="alert">{error}</p>}
    {response && <div data-testid="operation-result" className="border p-2">
      <p>{response.operation} · {response.execution.success ? 'Thành công' : 'Thất bại'} · yêu cầu {response.execution.requestedProvider}/{response.execution.requestedModel} · thực tế {response.execution.actualProvider}/{response.execution.actualModel || 'API không trả model'} · {response.execution.latencyMs} ms · token {response.execution.tokensUsed ?? 'không rõ'}</p>
      {response.execution.error && <p role="alert">{response.execution.error}</p>}
      {response.result?.operation === 'predict' && <strong>Dự đoán, chưa kiểm chứng hành vi.</strong>}
      {response.result?.operation === 'audit' ? <AuditFindings findings={response.result.findings} /> : response.result && <pre className="whitespace-pre-wrap" data-testid="operation-output">{JSON.stringify(response.result, null, 2)}</pre>}
      <details><summary>Nguồn và ngữ cảnh đã gửi</summary><pre className="text-xs whitespace-pre-wrap">{JSON.stringify({ selections: response.selections, context: response.context, diff: response.diff }, null, 2)}</pre></details>
      {replacement !== undefined && <>
        <button onClick={() => setPreview(!preview)}>Xem trước thay thế</button>
        {preview && <div data-testid="replacement-preview"><p>Đoạn gốc</p><pre className="whitespace-pre-wrap">{target?.selectedText}</pre><p>Đề xuất thay thế</p><pre className="whitespace-pre-wrap">{replacement}</pre>
          <button disabled={!canApply} onClick={() => void applyReplacement()}>Áp dụng vào draft</button><p>Áp dụng chỉ sửa draft. Cần bấm Lưu file riêng. Revision cũ chỉ xem đề xuất.</p></div>}
      </>}
    </div>}
  </section>;
}
