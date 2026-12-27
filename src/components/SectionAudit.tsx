import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { AuditFindings } from './OperationPanel';
import { splitParts } from '../sections';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { AuditFinding, OperationRequest, OperationResponse, TextSelection } from '../operation-types';

/** of: the conditions the part was checked under, so a result is never counted under other ones. */
type Outcome = { findings?: AuditFinding[]; error?: Message; of: string };
export type AuditChecks = { name: string; key: string; checks: { ask: string; look: string; must: string[]; never: string[] }[] };
/**
 * One audit call per part, in order, through the ordinary audit operation. Mount with a key that names the exact text.
 * A part's result holds only for the model, the extra request and the set of checks it was asked with; once one of them changes,
 * the result is shown as an earlier check, counts nowhere, and the part is checked again.
 */
export default function SectionAudit({ material, workspaceId, provider, model, userRequest, checks }: { material: TextSelection; workspaceId: string; provider: string; model: string; userRequest: string; checks?: AuditChecks }) {
  const { L, say, n } = useUi(), parts = useMemo(() => splitParts(material.selectedText), [material]);
  const [done, setDone] = useState<Record<number, Outcome>>({}), [at, setAt] = useState(-1), stop = useRef(false);
  const of = JSON.stringify([provider, model, userRequest, checks?.key || '']), now = useRef(of); now.current = of;
  useEffect(() => () => { stop.current = true; }, []);
  const current = (i: number) => done[i]?.of === of ? done[i] : undefined, earlier = (i: number) => done[i] && done[i].of !== of ? done[i] : undefined;
  const name = (i: number) => parts[i].titles.length ? `${parts[i].titles[0]}${parts[i].titles.length > 1 ? ` … ${parts[i].titles.at(-1)}` : ''}` : `${L('từ dòng', 'from line')} ${parts[i].line}`;
  async function run() {
    stop.current = false;
    const asked = of;
    for (let i = 0; i < parts.length && !stop.current; i++) {
      // A change of model, request or checks while it runs ends the run: what is still coming back belongs to the old conditions.
      if (now.current !== asked) break;
      if (done[i]?.findings && done[i].of === asked) continue;
      setAt(i);
      const { start, end } = parts[i], from = material.range.start;
      const outline = L(`Đây là phần ${i + 1}/${parts.length} của một văn bản dài. Chỉ nêu vấn đề nằm trong phần này. Các phần: ${parts.map((_, j) => name(j)).join(' | ')}`, `This is part ${i + 1} of ${parts.length} of a long text. Report only problems inside this part. The parts: ${parts.map((_, j) => name(j)).join(' | ')}`);
      const request: OperationRequest = { contractVersion: 'm2-v1', workspaceId, operation: 'audit', provider, model, fullDocument: false, userRequest: [userRequest, outline].filter(Boolean).join('\n\n').slice(0, 4000),
        selections: [{ ...material, range: { start: from + start, end: from + end }, selectedText: material.selectedText.slice(start, end) }], ...(checks ? { checks: checks.checks } : {}) };
      let outcome: Outcome;
      try {
        const response = await api<OperationResponse>('/llm-operation', request);
        outcome = response.result?.operation === 'audit' ? { findings: response.result.findings, of: asked } : { error: response.execution.error || ['Phần này không có kết quả dùng được.', 'This part gave no usable result.'], of: asked };
      } catch (e) { outcome = { error: toMessage(e), of: asked }; }
      setDone(previous => ({ ...previous, [i]: outcome }));
    }
    setAt(-1);
  }
  const now_ = parts.map((_, i) => current(i)), finished = now_.filter(o => o?.findings).length, found = now_.reduce((sum, o) => sum + (o?.findings?.length || 0), 0), failed = now_.some(o => o?.error);
  const stale = parts.filter((_, i) => earlier(i)).length;
  return <section className="box" aria-label={L('Kiểm từng phần', 'Check part by part')}>
    <div className="head"><h2>{L('Kiểm từng phần', 'Check part by part')}</h2><strong data-testid="parts-progress">{finished}/{parts.length} {L('phần', parts.length === 1 ? 'part' : 'parts')} · {n(found)} {L('phát hiện', found === 1 ? 'finding' : 'findings')}</strong>
      {at >= 0 ? <button onClick={() => { stop.current = true; }}>{L('Dừng sau phần này', 'Stop after this part')}</button>
        : <button className="go" disabled={!provider || !model || finished === parts.length} onClick={() => void run()}>{failed ? L('Chạy lại phần lỗi', 'Rerun the failed parts') : stale && !finished ? L(`Kiểm lại ${parts.length} phần`, `Check the ${parts.length} parts again`) : finished ? L('Chạy tiếp', 'Go on') : `${L('Kiểm', 'Check')} ${parts.length} ${L('phần', parts.length === 1 ? 'part' : 'parts')}`}</button>}</div>
    <p className="pad tight"><small>{checks ? L(`Theo bộ câu hỏi ${checks.name}.`, `Against the set of checks ${checks.name}.`) : L('Theo các câu hỏi của app; chọn bộ câu hỏi riêng ở “Việc cần làm: Kiểm tra” nếu cần.', 'Against the app’s own questions; choose a set of your own under the audit task if you need one.')} {L(`Mỗi phần là một lần gọi AI. Hai câu chống nhau ở hai phần khác nhau có thể bị bỏ sót.`, 'Each part is one AI call. Two clashing rules in different parts can be missed.')}</small></p>
    {!!stale && <p className="pad tight note" role="note"><small>{L(`${n(stale)} phần có kết quả của lần kiểm trước, khi model, yêu cầu bổ sung hoặc bộ câu hỏi còn khác. Các kết quả đó không được tính; bấm kiểm để kiểm lại.`, `${n(stale)} ${stale === 1 ? 'part has a result' : 'parts have results'} from an earlier check, made with another model, extra request or set of checks. They do not count; press check to check again.`)}</small></p>}
    {parts.map((part, i) => <details key={i} open={!!current(i)?.findings?.length || !!current(i)?.error}><summary>{i + 1}. {name(i)} <small>{at === i ? L('đang kiểm…', 'checking…') : current(i)?.error ? L('lỗi', 'failed') : current(i)?.findings ? `${n(current(i)!.findings!.length)} ${L('phát hiện', 'findings')}` : earlier(i) ? L('kết quả của lần kiểm trước, không tính', 'from an earlier check, not counted') : `${n(part.end - part.start)} ${L('ký tự', 'characters')}`}</small></summary>
      {current(i)?.error && <p role="alert" className="note bad">{say(current(i)!.error!)}</p>}{current(i)?.findings && <AuditFindings findings={current(i)!.findings!} />}
      {earlier(i)?.findings && <div className="earlier"><p><small>{L('Lần kiểm trước, với điều kiện khác:', 'The earlier check, under other conditions:')}</small></p><AuditFindings findings={earlier(i)!.findings!} /></div>}</details>)}
  </section>;
}
