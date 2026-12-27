import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, request } from '../api';
import { DIFFERENCE_KINDS, differences, questionText } from '../differences';
import type { Difference, DifferenceKind, Meaning, MeaningItem } from '../differences';
import { copyText } from './clipboard';
import { ExpandButton, usePopout } from './popout';
import { isUsable } from './PromptAIIntegration';
import { setSettings, toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import type { AIIntegrationState } from '../types';
import type { OperationRequest, OperationResponse } from '../operation-types';
import type { DocumentComparison } from '../workspace-types';

const KINDS: Record<DifferenceKind, Pair> = { changed: ['Đổi', 'Changed'], lost: ['Mất', 'Lost'], added: ['Thêm', 'Added'], moved: ['Dời chỗ', 'Moved'] };
const MEANINGS: Record<Meaning, Pair> = { same: ['Giữ nguyên', 'Same'], weaker: ['Yếu đi', 'Weaker'], stronger: ['Mạnh hơn', 'Stronger'], different: ['Đổi nghĩa', 'Different'], lost: ['Mất', 'Lost'], new: ['Mới', 'New'], unclear: ['Chưa rõ', 'Unclear'] };
/** Few enough per call for a model to answer each one with care, and for the request to stay under the server's limit. */
function batches(list: Difference[]) {
  const result: Difference[][] = []; let size = 0;
  for (const d of list) {
    const length = (d.oldText?.length || 0) + (d.newText?.length || 0);
    if (!result.length || result.at(-1)!.length >= 20 || size + length > 15000) { result.push([]); size = 0; }
    result.at(-1)!.push(d); size += length;
  }
  return result;
}
/** Only what differs, sorted into kinds, and what an agent makes of each difference. Mount with a key that names both texts. */
export default function AutomaticDiff({ result, diff, workspaceId, heads, actions, asking }: {
  result: DocumentComparison; diff: Omit<NonNullable<OperationRequest['diff']>, 'factIds'>; workspaceId: string;
  heads: [React.ReactNode, React.ReactNode]; actions: React.ReactNode; asking: boolean;
}) {
  const { L, say, n, adv, lang, tab } = useUi();
  const [a, b] = useMemo(() => (['oldText', 'newText'] as const).map(side => result.rows.map(row => row[side]).filter(line => line !== undefined).join('\n')), [result]);
  const list = useMemo(() => differences(a, b), [a, b]);
  const [only, setOnly] = useState<DifferenceKind | ''>(''), [pop, setPop] = useState(false), shell = usePopout<HTMLElement>(pop, () => setPop(false));
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} }), [provider, setProvider] = useState(''), [model, setModel] = useState('');
  const [answers, setAnswers] = useState<Record<string, MeaningItem>>({}), [by, setBy] = useState(''), [partial, setPartial] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState<Message>(''), [note, setNote] = useState<Message>(''), generation = useRef(0), loading = useRef(0);
  const shown = only ? list.filter(d => d.kind === only) : list, open = shown.filter(d => !answers[d.id]), todo = open.length ? open : shown, calls = batches(todo).length;
  const usable = Object.entries(providers.providers).filter(([, p]) => isUsable(p));
  useEffect(() => {
    // Also when coming back from Settings, where a provider may just have been connected.
    if (!asking || tab !== 'diff') return;
    const token = ++loading.current;
    request<AIIntegrationState>('/api/ai/state').then(state => {
      if (token !== loading.current) return;
      setProviders(state); const current = state.providers[provider], first = Object.entries(state.providers).find(([, p]) => isUsable(p));
      if (current && isUsable(current)) setModel(previous => previous || current.defaultModel); else { setProvider(first?.[0] || ''); setModel(first?.[1].defaultModel || ''); }
    }, e => { if (token === loading.current) setError(toMessage(e)); });
    return () => { loading.current++; };
  }, [asking, tab]);
  useEffect(() => () => { generation.current++; }, []);
  function pick(id: string) { loading.current++; stop(); setAnswers({}); setProvider(id); setModel(providers.providers[id]?.defaultModel || ''); }
  function stop() { generation.current++; setBusy(false); }
  async function ask() {
    const token = ++generation.current; setBusy(true); setError(''); setNote('');
    try {
      for (const batch of batches(todo)) {
        const response = await api<OperationResponse>('/llm-operation', { contractVersion: 'm2-v1', workspaceId, operation: 'meaning', selections: [], fullDocument: false, provider, model,
          diff: { ...diff, factIds: batch.map(d => d.id) }, userRequest: L('Viết explanation bằng tiếng Việt.', 'Write every explanation in English.') } satisfies OperationRequest);
        if (token !== generation.current) return;
        const { result: found, execution } = response;
        if (found?.operation !== 'meaning') { setError(execution.error || ['AI không trả về kết quả dùng được.', 'The AI gave no usable result.']); return; }
        setAnswers(previous => ({ ...previous, ...Object.fromEntries(found.items.map(item => [item.id, item])) }));
        setBy(`${execution.actualProvider}/${execution.actualModel || execution.requestedModel}`); setPartial(!response.texts);
      }
    } catch (e) { if (token === generation.current) setError(toMessage(e)); }
    finally { if (token === generation.current) setBusy(false); }
  }
  const text = (d: Difference, side: 'old' | 'new') => d.words ? d.words.filter(p => side === 'old' ? !p.added : !p.removed).map((p, i) => p.added || p.removed ? <mark key={i}>{p.value}</mark> : p.value) : side === 'old' ? d.oldText : d.newText;
  const place = (line?: number, section?: string) => line === undefined ? null : <small>{L('dòng', 'line')} {n(line)}{section ? ` · ${section}` : ''}</small>;
  return <section ref={shell} className="auto" aria-label="Automatic Diff">
    <div className="bar">
      <div className="chips" role="group" aria-label={L('Lọc theo loại khác biệt', 'Filter by kind of difference')}>{DIFFERENCE_KINDS.map(kind => { const count = list.filter(d => d.kind === kind).length;
        return <button key={kind} data-kind={kind} disabled={!count} aria-pressed={only === kind} onClick={() => setOnly(only === kind ? '' : kind)}>{say(KINDS[kind])} {n(count)}</button>; })}</div>
      <div className="end">{actions}<ExpandButton open={pop} name={L('khung khác biệt', 'the differences')} toggle={() => setPop(!pop)} /></div>
    </div>
    {asking && <div className="ask" role="group" aria-label="Ask Agents">
      {!usable.length ? <><p>{L('Chưa kết nối AI nào. Sao chép câu hỏi để dán vào bất kỳ chat nào, hoặc kết nối trong Cài đặt.', 'No AI is connected. Copy the question into any chat, or connect one in Settings.')}</p>
        <button onClick={() => setSettings({ tab: 'set' })}>{L('Mở Cài đặt', 'Open Settings')}</button></> : <>
        <select aria-label={L('AI trả lời', 'AI to ask')} value={provider} onChange={e => pick(e.target.value)}>{usable.map(([id, p]) => <option key={id} value={id}>{p.name || id}</option>)}</select>
        {(adv || !providers.providers[provider]?.defaultModel) && <input aria-label={L('Model trả lời', 'Model to ask')} placeholder="Model" value={model} onChange={e => { stop(); setAnswers({}); setModel(e.target.value); }} />}
        {busy ? <button onClick={stop}>{L('Dừng', 'Stop')}</button> : <button className="go" disabled={!provider || !model || !shown.length} onClick={() => void ask()}>{L(`Hỏi về ${n(todo.length)} chỗ`, `Ask about ${n(todo.length)}`)}</button>}
        <p>{busy ? L('Đang hỏi…', 'Asking…') : L(`Gửi các chỗ đang hiện kèm hai bản tới AI đã chọn, ${n(calls)} lần gọi.`, `Sends what is listed, with both versions, to the chosen AI in ${n(calls)} ${calls === 1 ? 'call' : 'calls'}.`)}</p></>}
      <button disabled={!shown.length} onClick={() => void copyText(questionText(shown, a, b, lang)).then(() => setNote(['Đã sao chép câu hỏi.', 'Question copied.']), e => setNote(toMessage(e)))}>{L('Sao chép câu hỏi', 'Copy the question')}</button>
      {note && <span role="status">{say(note)}</span>}
      {error && <p role="alert" className="note bad">{say(error)}</p>}
      {by && <p className="wide-line"><small>{by}. {L('Đây là ý kiến của AI về câu chữ, chưa kiểm chứng hành vi của model.', 'This is an AI’s opinion of the wording; how a model behaves has not been tested.')}{partial && ` ${L('Hai bản quá dài nên AI chỉ nhận danh sách này, không đọc được cả bài.', 'Both versions were too long to send, so the AI saw only this list and not the whole text.')}`}</small></p>}
    </div>}
    <div className="heads"><span />{heads.map((head, i) => <div key={i}><b>{i ? 'B' : 'A'}</b><div>{head}</div></div>)}</div>
    <div className="differences" data-testid="differences" tabIndex={0} role="group" aria-label={L('Các chỗ khác nhau', 'Differences')}>
      {!list.length && <p className="pad">{L('Câu chữ hai bản giống nhau. Khác biệt về ký hiệu gạch đầu dòng, khoảng trắng hay cách xuống dòng chỉ hiện ở “Xem cả bài”.', 'The wording is the same. Differences in bullets, spacing or line breaks show only under “Show the whole text”.')}</p>}
      {shown.map(d => { const answer = asking ? answers[d.id] : undefined; return <article key={d.id} data-kind={d.kind}>
        <strong>{say(KINDS[d.kind])}</strong>
        <div>{place(d.oldLine, d.oldSection)}{text(d, 'old')}</div><div>{place(d.newLine, d.newSection)}{text(d, 'new')}</div>
        {answer && <p data-meaning={answer.meaning}><b>{say(MEANINGS[answer.meaning])}.</b> {answer.explanation}
          {answer.quote && answer.quoteVerified && <q>{answer.quote}</q>}
          {!answer.quoteVerified && <small>{L('AI chưa dẫn được nguyên văn câu giữ luật này; hãy tự tìm trước khi tin.', 'The AI did not quote a real sentence that keeps this rule; look for it yourself before you trust this.')}</small>}</p>}
      </article>; })}
    </div>
  </section>;
}
