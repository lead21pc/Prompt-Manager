import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import InstructionPreview from './InstructionPreview';
import { PhysicalDiff } from './PhysicalDiff';
import { isUsable } from './PromptAIIntegration';
import { copyText } from './clipboard';
import { api, request } from '../api';
import { fillVariables, variables } from '../document-kind';
import type { DocumentKind } from '../document-kind';
import { similarRules, splitSections } from '../sections';
import { toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import type { AIIntegrationState } from '../types';
import type { DocumentComparison } from '../workspace-types';

type Case = { name: string; values: Record<string, string>; expect: string };
type Result = { text: string; from: string };
type Work = { cases: Case[]; at: number; A: Result; B: Result };
type RunResult = { text: string; success: boolean; error?: string; latencyMs: number; tokensUsed?: number; actualModel?: string; truncated?: boolean };
const empty = (): Work => ({ cases: [{ name: '', values: {}, expect: '' }], at: 0, A: { text: '', from: '' }, B: { text: '', from: '' } });
const text = (value: any) => typeof value === 'string' ? value : '';
/** Values and answers belong to one file and stay on this computer; they never go into the prompt file. */
function load(key: string): Work {
  try {
    const saved = JSON.parse(localStorage.getItem(key)!), side = (r: any): Result => ({ text: text(r?.text), from: text(r?.from) });
    const cases = saved.cases.map((c: any): Case => ({ name: text(c?.name), expect: text(c?.expect), values: Object.fromEntries(Object.entries(c?.values || {}).filter(([, v]) => typeof v === 'string')) as Record<string, string> }));
    if (cases.length) return { cases, at: Number.isInteger(saved.at) && cases[saved.at] ? saved.at : 0, A: side(saved.A), B: side(saved.B) };
  } catch { /* First use or damaged storage. */ }
  return empty();
}

export function Outline({ value, goLine }: { value: string; goLine: (line: number) => void }) {
  const { L, n } = useUi(), settled = useDeferredValue(value);
  const sections = useMemo(() => splitSections(settled), [settled]), similar = useMemo(() => similarRules(settled), [settled]);
  const longest = Math.max(1, ...sections.map(s => s.end - s.start));
  return <div className="scroll">
    <ul className="outline">{sections.map(s => <li key={s.start}><button style={{ paddingLeft: `${Math.max(0, s.level - 1) * 18 + 12}px` }} onClick={() => goLine(s.line)}>
      <span>{s.title || L('(phần chưa có tiêu đề)', '(text without a heading)')}</span><meter max={longest} value={s.end - s.start} aria-hidden="true" /><small>{n(s.end - s.start)} {L('ký tự', 'characters')}</small></button></li>)}</ul>
    <section className="pad" aria-label={L('Câu giống nhau', 'Similar rules')}><h2>{L('Câu giống nhau', 'Similar rules')} · {n(similar.length)}</h2>
      <p><small>{similar.length ? L('So theo từ ngữ. Hai câu giống nhau có thể đều cần; hai câu chống nhau có thể dùng từ khác hẳn.', 'Compared by wording. Two similar rules may both be needed, and two clashing rules may share no words.')
        : L('Không có hai câu nào trùng phần lớn từ ngữ.', 'No two rules share most of their words.')}</small></p>
      {similar.slice(0, 40).map((pair, i) => <div key={i} className="finding"><p><strong>{pair.same ? L('Trùng nguyên câu', 'Same rule twice') : L('Gần giống', 'Nearly the same')}</strong></p>
        {[pair.a, pair.b].map(rule => <button key={rule.line} className="rule" onClick={() => goLine(rule.line)}><small>{L('Dòng', 'Line')} {rule.line}{rule.section && ` · ${rule.section}`}</small>{rule.text}</button>)}</div>)}
      {similar.length > 40 && <p><small>{L('Chỉ hiện 40 cặp đầu.', 'Only the first 40 pairs are shown.')}</small></p>}</section>
  </div>;
}

type Pane = 'fill' | 'run' | 'outline' | 'preview';
const PANES: Record<Pane, Pair> = { fill: ['Điền biến', 'Fill blanks'], run: ['Chạy thử', 'Trial run'], outline: ['Dàn ý', 'Outline'], preview: ['Xem trước', 'Preview'] };
/** Everything beside the editor. Mount with key={documentId}. */
export default function SidePane({ documentId, path, value, kind, goLine }: { documentId: string; path: string; value: string; kind: DocumentKind; goLine: (line: number) => void }) {
  const { L, say, n, adv } = useUi(), key = `prompt-work-${documentId}`;
  const panes: Pane[] = kind === 'prompt' ? ['fill', 'run', 'outline'] : ['preview', 'outline'];
  const [pick, setPick] = useState<Pane>('preview'), pane = panes.includes(pick) ? pick : panes[0];
  const [work, setWork] = useState(() => load(key)), [note, setNote] = useState<Message>('');
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} }), [provider, setProvider] = useState(''), [model, setModel] = useState('');
  const [busy, setBusy] = useState<'' | 'A' | 'B'>(''), [error, setError] = useState<Message>(''), [diff, setDiff] = useState<DocumentComparison | null>(null);
  const names = useMemo(() => variables(value), [value]), current = work.cases[work.at], filled = fillVariables(value, current.values), left = variables(filled);
  /** Reads the stored state first, so an answer that arrives after another file was opened still lands in the right place. */
  function update(change: (w: Work) => Work) {
    const next = change(load(key)); setWork(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { setNote(['Không lưu được giá trị trên máy này; chúng sẽ mất khi đóng app.', 'These values could not be stored on this computer and will be lost when the app closes.']); }
  }
  const edit = (patch: Partial<Case>) => update(w => ({ ...w, cases: w.cases.map((c, i) => i === w.at ? { ...c, ...patch } : c) }));
  useEffect(() => { setNote(''); }, [value, work]);
  useEffect(() => { setDiff(null); }, [work.A.text, work.B.text]);
  useEffect(() => {
    if (pane !== 'run') return;
    request<AIIntegrationState>('/api/ai/state').then(state => {
      setProviders(state); const first = Object.entries(state.providers).find(([, p]) => isUsable(p));
      if (!provider && first) { setProvider(first[0]); setModel(first[1].defaultModel); }
    }, e => setError(toMessage(e)));
  }, [pane]);
  async function run(side: 'A' | 'B') {
    setBusy(side); setError('');
    try {
      const result = await request<RunResult>('/api/ai/run', { provider, model, text: filled });
      if (!result.success) { setError(result.error || ['Lần chạy thất bại.', 'The run failed.']); return; }
      const from = [`${provider}/${result.actualModel || model}`, current.name || `${L('Bộ', 'Set')} ${work.at + 1}`, `${n(Math.round(result.latencyMs / 100) / 10)} s`, result.tokensUsed !== undefined && `${n(result.tokensUsed)} token`, result.truncated && L('bị cắt vì hết giới hạn độ dài', 'cut off at the length limit')].filter(Boolean).join(' · ');
      update(w => ({ ...w, [side]: { text: result.text, from } }));
    } catch (e) { setError(toMessage(e)); } finally { setBusy(''); }
  }
  const expected = current.expect.split('\n').map(line => line.trim()).filter(Boolean), usable = Object.values(providers.providers).some(isUsable);
  const has = (answer: string, wanted: string) => answer.normalize('NFC').toLocaleLowerCase().includes(wanted.normalize('NFC').toLocaleLowerCase());
  return <div className="box side-pane">
    <div className="bar"><div className="seg" role="group" aria-label={L('Phần bên cạnh', 'Side panel')}>{panes.map(p => <button key={p} aria-pressed={p === pane} onClick={() => setPick(p)}>{say(PANES[p])}</button>)}</div>
      {(pane === 'fill' || pane === 'run') && <><select aria-label={L('Bộ giá trị', 'Set of values')} value={work.at} onChange={e => update(w => ({ ...w, at: Number(e.target.value) }))}>{work.cases.map((c, i) => <option key={i} value={i}>{c.name || `${L('Bộ', 'Set')} ${i + 1}`}</option>)}</select>
        {pane === 'fill' && <><button onClick={() => update(w => ({ ...w, cases: [...w.cases, { name: '', values: { ...w.cases[w.at].values }, expect: w.cases[w.at].expect }], at: w.cases.length }))}>{L('Thêm bộ', 'Add a set')}</button>
          {work.cases.length > 1 && <button onClick={() => update(w => ({ ...w, cases: w.cases.filter((_, i) => i !== w.at), at: Math.max(0, w.at - 1) }))}>{L('Xóa bộ này', 'Delete this set')}</button>}</>}</>}</div>
    {pane === 'preview' && <InstructionPreview documentId={documentId} path={path} text={value} />}
    {pane === 'outline' && <Outline value={value} goLine={goLine} />}
    {pane === 'fill' && <><div className="scroll pad">
      {!names.length && <p>{L('Prompt này chưa có biến. Viết {{tên biến}} ở chỗ cần thay đổi mỗi lần dùng, ô điền sẽ hiện ở đây.', 'This prompt has no blanks yet. Write {{name}} where the text changes each time; a box for it appears here.')}</p>}
      {work.cases.length > 1 && <label>{L('Tên bộ', 'Name of the set')}<input value={current.name} maxLength={60} onChange={e => edit({ name: e.target.value })} /></label>}
      {names.map(name => <label key={name}>{name}<textarea className="short one" aria-label={name} value={current.values[name] || ''} onChange={e => edit({ values: { ...current.values, [name]: e.target.value } })} /></label>)}
      <h2>{L('Prompt đã điền', 'The filled prompt')}</h2><pre data-testid="filled-prompt">{filled.split(/(\{\{[^{}\r\n]+\}\})/).map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part)}</pre>
    </div><div className="foot row"><small>{n(filled.length)} {L('ký tự', 'characters')}{!!left.length && ` · ${L('còn trống', 'still empty')}: ${left.join(', ')}`}</small>{note && <span role="status">{say(note)}</span>}
      <button className="go" disabled={!filled.trim()} onClick={() => void copyText(filled).then(() => setNote(['Đã sao chép.', 'Copied.']), e => setNote(toMessage(e)))}>{L('Sao chép prompt đã điền', 'Copy the filled prompt')}</button></div></>}
    {pane === 'run' && <div className="scroll pad">
      <p><small>{usable ? L('Chạy bản nháp đang mở với bộ giá trị ở trên. Nội dung được gửi tới provider bạn chọn.', 'Runs the open draft with the set of values above. The text is sent to the provider you choose.')
        : L('Chưa kết nối AI nào. Bạn vẫn có thể chạy prompt ở nơi khác rồi dán hai câu trả lời vào đây để so.', 'No AI is connected. You can still run the prompt elsewhere and paste both answers here to compare.')}</small></p>
      {usable && <div className="row"><label>Provider<select aria-label={L('Provider chạy thử', 'Trial provider')} value={provider} onChange={e => { setProvider(e.target.value); setModel(providers.providers[e.target.value]?.defaultModel || ''); }}>{Object.entries(providers.providers).filter(([, p]) => isUsable(p)).map(([id, p]) => <option key={id} value={id}>{p.name || id}</option>)}</select></label>
        <label>Model<input aria-label={L('Model chạy thử', 'Trial model')} value={model} onChange={e => setModel(e.target.value)} /></label></div>}
      {!!left.length && <p className="note">{L('Còn biến chưa điền', 'Blanks still empty')}: {left.join(', ')}</p>}
      {error && <p role="alert" className="note bad">{say(error)}</p>}
      <div className="pairs">{(['A', 'B'] as const).map(side => <div key={side} className="answer"><div className="row"><strong>{L('Câu trả lời', 'Answer')} {side}</strong>
        {usable && <button className={side === 'A' && !work.A.text || side === 'B' && !!work.A.text && !work.B.text ? 'go' : ''} disabled={!!busy || !provider || !filled.trim()} onClick={() => void run(side)}>{busy === side ? L('Đang chạy…', 'Running…') : `${L('Chạy vào', 'Run into')} ${side}`}</button>}</div>
        {work[side].from && <small>{work[side].from}</small>}
        <textarea aria-label={`${L('Câu trả lời', 'Answer')} ${side}`} placeholder={L('Chạy, hoặc dán câu trả lời vào đây', 'Run it, or paste an answer here')} value={work[side].text} onChange={e => update(w => ({ ...w, [side]: { text: e.target.value, from: '' } }))} />
        {!!work[side].text.trim() && expected.map(wanted => <p key={wanted} data-testid={`expect-${side}`}>{has(work[side].text, wanted) ? '✓' : '✕'} {wanted}{!has(work[side].text, wanted) && ` · ${L('không thấy', 'not found')}`}</p>)}</div>)}</div>
      <label>{L('Câu trả lời cần có (mỗi dòng một ý)', 'The answer must contain (one per line)')}<textarea className="short" value={current.expect} onChange={e => edit({ expect: e.target.value })} /></label>
      <div className="row"><button disabled={!work.A.text.trim() || !work.B.text.trim()} onClick={() => void api<DocumentComparison>('/diff', { left: { kind: 'text', text: work.A.text }, right: { kind: 'text', text: work.B.text } }).then(setDiff, e => setError(toMessage(e)))}>{L('So hai câu trả lời', 'Compare the two answers')}</button></div>
      {diff && <PhysicalDiff diff={diff} heads={[<p key="a">{work.A.from || 'A'}</p>, <p key="b">{work.B.from || 'B'}</p>]} />}
      {adv && <p><small>{L('Hai câu trả lời chỉ là hai mẫu. Chạy lại cùng một prompt cũng có thể ra khác.', 'Two answers are only two samples. The same prompt can answer differently when run again.')}</small></p>}
    </div>}
  </div>;
}
