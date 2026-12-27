import React, { useEffect, useRef, useState } from 'react';
import { api, request } from '../api';
import ManualCheck from './ManualCheck';
import { useCheckSet } from './CheckSets';
import SectionAudit from './SectionAudit';
import { isUsable } from './PromptAIIntegration';
import { splitParts } from '../sections';
import { UiError, toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import type { OpenDocument, WorkspaceDocument } from '../workspace-types';
import type { AIIntegrationState } from '../types';
import type { TextSelection, OperationRequest, OperationResponse, LlmOperation, AuditClass, AuditFinding } from '../operation-types';

const operationApi = <T,>(route: string, body: unknown) => api<T>(`/llm-operation${route}`, body);
const classLabels: Record<AuditClass, Pair> = { 'rule-conflict': ['Xung đột quy tắc', 'Rule conflict'], 'wording-regression': ['Mất bảo đảm trong câu chữ', 'Guarantee lost in the wording'], 'regression-risk': ['Rủi ro hồi quy', 'Regression risk'],
  tradeoff: ['Đánh đổi có chủ đích', 'Deliberate trade-off'], compression: ['Nén giữ nghĩa', 'Shorter, same meaning'], ambiguity: ['Mơ hồ', 'Ambiguity'], 'format-only': ['Chỉ định dạng', 'Format only'], unclassified: ['Chưa phân loại', 'Not classified'] };
const operationLabels: Partial<Record<LlmOperation, Pair>> = { explain: ['Giải thích đoạn này', 'Explain this passage'], audit: ['Tìm vấn đề', 'Find problems'], improve: ['Đề xuất viết lại', 'Suggest a rewrite'], predict: ['Dự đoán tác động', 'Predict the effect'] };
export function AuditFindings({ findings }: { findings: AuditFinding[] }) {
  const { L, say } = useUi();
  return <div data-testid="operation-output" className="stack">
    <strong>{L('Audit trên câu chữ, chưa kiểm chứng hành vi của model.', 'This audit reads the wording; how a model behaves has not been tested.')}</strong>
    {!findings.length && <p>{L('Model không nêu phát hiện nào. Điều này không chứng minh instruction không có lỗi.', 'The model reported nothing. That does not prove the instruction has no problems.')}</p>}
    {findings.map((f, i) => <article key={i} data-testid="audit-finding" className="finding">
      <p><strong>{say(classLabels[f.classification])}</strong> · {f.finding}</p>
      <blockquote>{f.evidence}{f.secondQuote && <><br />⟷ {f.secondQuote}</>}</blockquote>
      {!f.quoteVerified && <p role="status" className="note">{L('Trích dẫn không khớp nguyên văn nguồn đã gửi; hãy tự đối chiếu trước khi tin phát hiện này.', 'The quote does not match the text that was sent; check it yourself before trusting this finding.')}</p>}
      <dl>{([[L('Hệ quả', 'Impact'), f.impact], [L('Quy tắc đang phụ trách', 'Rule in charge'), f.owner], [L('Sửa nhỏ nhất', 'Smallest fix'), f.smallestFix], [L('Phép thử', 'Test'), f.regressionTest], [L('Chưa chắc', 'Uncertain'), f.uncertainty]] as const)
        .filter(([, value]) => value).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    </article>)}
  </div>;
}
export default function OperationPanel({ visible, workspaceId, pending, diff, documents, opened, draft, apply, created }: {
  visible: boolean; workspaceId: string; pending: TextSelection | null; diff: OperationRequest['diff']; documents: WorkspaceDocument[];
  opened: OpenDocument | null; draft: string | undefined; apply: (text: string) => void; created: (id: string) => Promise<void>;
}) {
  const { L, say, adv, n } = useUi(), own = useCheckSet(workspaceId, documents, created);
  const [selections, setSelections] = useState<TextSelection[]>([]);
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} });
  const [provider, setProvider] = useState(''), [model, setModel] = useState('');
  const [pasted, setPasted] = useState(''), [chosen, setChosen] = useState<'hand' | 'ai' | ''>('');
  const mode = chosen || (Object.values(providers.providers).some(isUsable) ? 'ai' : 'hand');
  const [operation, setOperation] = useState<LlmOperation>('explain');
  const [userRequest, setUserRequest] = useState(''), [fullDocument, setFullDocument] = useState(false);
  const [useDiff, setUseDiff] = useState(false), [busy, setBusy] = useState(false), [preview, setPreview] = useState(false);
  const [response, setResponse] = useState<OperationResponse | null>(null), [error, setError] = useState<Message>('');
  const requestRef = useRef<OperationRequest | null>(null), generation = useRef(0);
  const live = useRef({ opened, draft, selections }); live.current = { opened, draft, selections };
  function reset() { generation.current++; setResponse(null); setPreview(false); setBusy(false); setError(''); }
  async function loadProviders() {
    try {
      const state = await request<AIIntegrationState>('/api/ai/state'); setProviders(state);
      if (!provider) { const first = Object.entries(state.providers).find(([, p]) => isUsable(p)); if (first) { setProvider(first[0]); setModel(first[1].defaultModel); } }
    } catch (e) { setError(toMessage(e)); }
  }
  // Keys are edited in Settings, so read them again each time this tab opens.
  useEffect(() => { if (visible) void loadProviders(); }, [visible]);
  useEffect(() => { reset(); setSelections(previous => previous.filter(s => s.source.kind === 'text')); setUseDiff(false); }, [workspaceId]);
  useEffect(() => { reset(); }, [selections, documents, draft, diff, operation, provider, model, userRequest, fullDocument, useDiff, own.set?.key]);
  useEffect(() => () => { generation.current++; }, []);
  function stale(s: TextSelection) {
    if (s.source.kind === 'text') return false;
    const doc = documents.find(d => d.id === s.documentId);
    if (!doc) return true;
    if (s.source.kind === 'revision') return false;
    return !!doc.missing || doc.currentHash !== s.contentHash || (opened?.document.id === s.documentId && (opened.hash !== s.contentHash || draft !== opened.content.replace(/\r\n/g, '\n')));
  }
  function keep(index?: number) {
    if (!pending || stale(pending)) { setError(['Hãy chọn lại một đoạn từ nguồn đã lưu, còn hiệu lực.', 'Select a passage again from a saved source that is still current.']); return; }
    reset();
    setSelections(previous => index === undefined ? previous.length < 2 ? [...previous, pending] : previous : previous.map((s, i) => i === index ? pending : s));
  }
  async function keepPasted() {
    const text = pasted.replace(/\r\n/g, '\n'), digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const contentHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    reset(); setPasted('');
    setSelections(previous => previous.length < 2 ? [...previous, { documentId: '', source: { kind: 'text', text }, contentHash, range: { start: 0, end: text.length }, selectedText: text }] : previous);
  }
  /** The saved file as one passage. A long one is then checked part by part. */
  const whole: TextSelection | null = opened && opened.content ? { documentId: opened.document.id, source: { kind: 'current', documentId: opened.document.id }, contentHash: opened.hash, range: { start: 0, end: opened.content.replace(/\r\n/g, '\n').length }, selectedText: opened.content.replace(/\r\n/g, '\n') } : null;
  const title = (s: TextSelection) => s.source.kind === 'text' ? L('Văn bản dán', 'Pasted text') : documents.find(d => d.id === s.documentId)?.relativePath || '';
  async function run() {
    const token = ++generation.current;
    const request: OperationRequest = { contractVersion: 'm2-v1', workspaceId, operation, selections,
      ...(useDiff && diff ? { diff } : {}), provider, model, userRequest, fullDocument,
      ...(operation === 'audit' && own.set ? { checks: own.set.checks.map(({ ask, look, must, never }) => ({ ask, look, must, never })) } : {}) };
    setBusy(true); setError(''); setResponse(null); setPreview(false); requestRef.current = request;
    try { const data = await operationApi<OperationResponse>('', request); if (token === generation.current) setResponse(data); }
    catch (e) { if (token === generation.current) setError(toMessage(e)); }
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
        current.draft !== current.opened.content.replace(/\r\n/g, '\n') || current.draft.slice(target.range.start, target.range.end) !== target.selectedText) throw new UiError(['Nguồn đã cũ; hãy chọn và chạy lại.', 'The source is out of date; select again and rerun.']);
      apply(current.draft.slice(0, target.range.start) + replacement + current.draft.slice(target.range.end)); reset();
    } catch (e) { setError(toMessage(e)); }
  }
  const name = (i: number) => i === 0 ? 'A' : 'B', stored = response?.execution;
  return <section aria-label={L('Thao tác LLM', 'Model check')} className="stack">
    <div className="row ways"><div className="seg" role="group" aria-label={L('Cách kiểm tra', 'How to check')}>
      <button aria-pressed={mode === 'hand'} onClick={() => setChosen('hand')}>{L('Tự kiểm tra', 'Check by hand')}</button><button aria-pressed={mode === 'ai'} onClick={() => setChosen('ai')}>{L('Nhờ AI kiểm tra', 'Ask an AI')}</button></div>
      {!Object.values(providers.providers).some(isUsable) && <small>{L('Chưa kết nối AI nào. Bạn có thể tự kiểm tra, hoặc kết nối trong Cài đặt.', 'No AI is connected. Check by hand, or connect one in Settings.')}</small>}</div>
    <div className="two even">
    <div className="box pad stay">
      <h2>{L('Đoạn cần kiểm tra', 'Passage to check')}</h2>
      {pending ? <blockquote data-testid="pending-selection">{pending.selectedText.slice(0, 300)}{pending.selectedText.length > 300 ? '…' : ''}</blockquote>
        : !selections.length && <p>{L('Dán prompt vào ô dưới đây, hoặc bôi đen một đoạn trong tab Soạn rồi quay lại.', 'Paste a prompt below, or select a passage in the Write tab and come back.')}</p>}
      {selections.length < 2 && <textarea className="short" aria-label={L('Dán prompt cần kiểm tra', 'Paste a prompt to check')} placeholder={selections.length ? L('Dán thêm bản B để đối chiếu', 'Paste a second version, B, to compare') : L('Dán prompt ở bất cứ đâu vào đây', 'Paste a prompt from anywhere')} value={pasted} onChange={e => setPasted(e.target.value)} />}
      <div className="row"><button className={pasted.trim() && !selections.length ? 'go' : ''} disabled={!pasted.trim() || selections.length >= 2} onClick={() => void keepPasted()}>{L('Dùng văn bản dán', 'Use the pasted text')}</button>
        <button className={selections.length || !pending ? '' : 'go'} disabled={!pending || selections.length >= 2} onClick={() => keep()}>{L('Giữ vùng chọn', 'Keep selection')}</button>
        {whole && <button disabled={selections.length >= 2 || stale(whole)} title={stale(whole) ? L('Lưu file trước', 'Save the file first') : opened!.document.relativePath} onClick={() => { reset(); setSelections(previous => [...previous, whole]); }}>{L('Lấy cả file đang mở', 'Take the whole open file')}</button>}</div>
      {selections.map((s, i) => <div key={i} data-testid={`selection-${i}`} className="finding">
        <p><strong>{L('Vùng chọn', 'Selection')} {name(i)}</strong> · {title(s)}</p>{adv && <><p className="tech">{s.source.kind === 'current' ? 'CURRENT · ' : s.source.kind === 'revision' ? `revision ${s.source.revisionId} · ` : ''} {s.range.start}–{s.range.end}</p><p className="tech">SHA-256 {s.contentHash}</p></>}
        {stale(s) && <p role="status" className="note">{L('Vùng chọn đã cũ; hãy chọn lại.', 'This selection is out of date; select it again.')}</p>}
        <blockquote tabIndex={0} aria-label={`${L('Nội dung', 'Text')} ${name(i)}`}>{s.selectedText.slice(0, 20000)}{s.selectedText.length > 20000 && '…'}</blockquote>
        <div className="row"><button onClick={() => { reset(); setSelections(previous => previous.filter((_, j) => i !== j)); }}>{L('Xóa', 'Remove')} {name(i)}</button>
          <button disabled={!pending} onClick={() => keep(i)}>{L('Thay', 'Replace')} {name(i)}</button></div>
      </div>)}
      {mode === 'ai' && !!selections.length && <p><small>{L('Đề xuất viết lại sẽ thay đoạn A và dùng đoạn B làm tham chiếu. Tối đa hai đoạn.', 'A rewrite replaces passage A and uses passage B as reference. Two passages at most.')}</small></p>}
      {mode === 'ai' && (adv || useDiff || fullDocument) && <div className="row">
        <button aria-pressed={useDiff} disabled={!diff} onClick={() => setUseDiff(!useDiff)}>{L('Dùng vùng thay đổi đang chọn', 'Include the chosen change')}{diff ? ` (${diff.factIds.join(', ')})` : ''}</button>
        <button aria-pressed={fullDocument} onClick={() => setFullDocument(!fullDocument)}>{L('Gửi cả tài liệu', 'Send the whole document')}</button>
      </div>}
    </div>
    <div className="stack">
    {mode === 'hand' && !selections[0] && <p className="box pad">{L('Danh sách câu hỏi hiện ở đây khi đã có prompt.', 'The questions appear here once there is a prompt.')}</p>}
    {mode === 'hand' && <div className="box pad">{own.picker}</div>}
    {mode === 'hand' && selections[0] && <ManualCheck key={`${own.set?.key || ''}:${selections[0].contentHash}:${selections[0].range.start}-${selections[0].range.end}`} id={`${selections[0].contentHash}:${selections[0].range.start}-${selections[0].range.end}`}
      name={title(selections[0])} text={selections[0].selectedText} other={selections[1]?.selectedText} set={own.set ? { key: own.set.key.split(':')[0], checks: own.set.checks } : undefined} />}
    {mode === 'ai' && <div className="box pad">
      <div className="row">
        <label>{L('Việc cần làm', 'Task')}<select aria-label={L('Thao tác LLM', 'Model task')} value={operation} onChange={e => setOperation(e.target.value as LlmOperation)}>{Object.entries(operationLabels).map(([id, label]) => <option key={id} value={id}>{say(label!)}</option>)}</select></label>
        <label>Provider<select aria-label={L('Provider thao tác', 'Task provider')} value={provider} onChange={e => { setProvider(e.target.value); setModel(providers.providers[e.target.value]?.defaultModel || ''); }}><option value="">{L('Chọn provider', 'Choose a provider')}</option>{Object.entries(providers.providers).map(([id, p]) => <option key={id} value={id}>{p.name || id}{!p.enabled ? L(' (đã tắt)', ' (off)') : ''}</option>)}</select></label>
        {(adv || !providers.providers[provider]?.defaultModel) && <label>Model<input aria-label={L('Model thao tác', 'Task model')} value={model} onChange={e => setModel(e.target.value)} /></label>}
      </div>
      {operation === 'audit' && own.picker}
      <label>{L('Yêu cầu bổ sung', 'Extra request')}<textarea aria-label={L('Yêu cầu bổ sung', 'Extra request')} className="short" maxLength={4000} value={userRequest} onChange={e => setUserRequest(e.target.value)} /></label>
      <div className="row"><button className="go" disabled={busy || !provider || !model || (!selections.length && !(useDiff && diff)) || selections.some(stale)} onClick={() => void run()}>{busy ? L('Đang gọi model…', 'Calling the model…') : L('Chạy thao tác', 'Run')}</button>
        <button disabled={!response && !error} onClick={() => { reset(); }}>{L('Xóa kết quả', 'Clear result')}</button></div>
      <p><small>{L('Đoạn đã giữ được gửi tới provider bạn chọn. Key và model đặt trong Cài đặt.', 'The kept passages are sent to the provider you choose. Set keys and models in Settings.')}</small></p>
      {error && <p role="alert" className="note bad">{say(error)}</p>}
    </div>}
    {mode === 'ai' && selections.length === 1 && !stale(selections[0]) && splitParts(selections[0].selectedText).length > 1 && <SectionAudit key={`${selections[0].contentHash}:${selections[0].range.start}-${selections[0].range.end}`} material={selections[0]} workspaceId={workspaceId} provider={provider} model={model} userRequest={userRequest}
      checks={operation === 'audit' && own.set ? { name: own.set.path, key: own.set.key, checks: own.set.checks.map(({ ask, look, must, never }) => ({ ask, look, must, never })) } : undefined} />}
    {mode === 'hand' && error && <p role="alert" className="note bad">{say(error)}</p>}
    {mode === 'ai' && response && stored && <div data-testid="operation-result" className="box pad">
      <p><small>{say(operationLabels[response.operation] || response.operation)} · {stored.success ? L('Thành công', 'Succeeded') : L('Thất bại', 'Failed')} · {L('thực tế', 'answered by')} {stored.actualProvider}/{stored.actualModel || L('API không trả model', 'model not reported')}{adv && <> · {L('yêu cầu', 'requested')} {stored.requestedProvider}/{stored.requestedModel} · {n(stored.latencyMs)} ms · token {stored.tokensUsed ?? L('không rõ', 'unknown')}</>}</small></p>
      {stored.error && <p role="alert" className="note bad">{say(stored.error)}</p>}
      {response.result?.operation === 'predict' && <strong>{L('Dự đoán, chưa kiểm chứng hành vi.', 'A prediction; behaviour has not been tested.')}</strong>}
      {response.result?.operation === 'audit' ? <AuditFindings findings={response.result.findings} /> : response.result && <pre data-testid="operation-output">{JSON.stringify(response.result, null, 2)}</pre>}
      {adv && <details><summary>{L('Nguồn và ngữ cảnh đã gửi', 'Source and context that were sent')}</summary><pre className="tech">{JSON.stringify({ selections: response.selections, context: response.context, diff: response.diff }, null, 2)}</pre></details>}
      {replacement !== undefined && <>
        <div className="row"><button aria-expanded={preview} onClick={() => setPreview(!preview)}>{L('Xem trước thay thế', 'Preview the replacement')}</button></div>
        {preview && <div data-testid="replacement-preview" className="stack"><p>{L('Đoạn gốc', 'Original')}</p><blockquote className="del">{target?.selectedText}</blockquote><p>{L('Đề xuất thay thế', 'Suggested replacement')}</p><blockquote className="add">{replacement}</blockquote>
          <div className="row"><button className="go" disabled={!canApply} onClick={() => void applyReplacement()}>{L('Áp dụng vào draft', 'Apply to the draft')}</button></div><p><small>{L('Áp dụng chỉ sửa draft; file chỉ đổi khi bạn bấm Lưu file. Đề xuất cho revision cũ chỉ để xem.', 'Applying changes only the draft; the file changes when you press Save file. A suggestion for an old revision is read-only.')}</small></p></div>}
      </>}
    </div>}
    </div>
    </div>
  </section>;
}
