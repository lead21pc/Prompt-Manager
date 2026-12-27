import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { AuditFindings } from './OperationPanel';
import { splitParts } from '../sections';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { AuditFinding, OperationRequest, OperationResponse, TextSelection } from '../operation-types';

type Outcome = { findings?: AuditFinding[]; error?: Message };
/** One audit call per part, in order, through the ordinary audit operation. Mount with a key that names the exact text. */
export default function SectionAudit({ material, workspaceId, provider, model, userRequest }: { material: TextSelection; workspaceId: string; provider: string; model: string; userRequest: string }) {
  const { L, say, n } = useUi(), parts = useMemo(() => splitParts(material.selectedText), [material]);
  const [done, setDone] = useState<Record<number, Outcome>>({}), [at, setAt] = useState(-1), stop = useRef(false);
  useEffect(() => { setDone({}); }, [provider, model]);
  useEffect(() => () => { stop.current = true; }, []);
  const name = (i: number) => parts[i].titles.length ? `${parts[i].titles[0]}${parts[i].titles.length > 1 ? ` … ${parts[i].titles.at(-1)}` : ''}` : `${L('từ dòng', 'from line')} ${parts[i].line}`;
  async function run() {
    stop.current = false;
    for (let i = 0; i < parts.length && !stop.current; i++) {
      if (done[i]?.findings) continue;
      setAt(i);
      const { start, end } = parts[i], from = material.range.start;
      const outline = L(`Đây là phần ${i + 1}/${parts.length} của một văn bản dài. Chỉ nêu vấn đề nằm trong phần này. Các phần: ${parts.map((_, j) => name(j)).join(' | ')}`, `This is part ${i + 1} of ${parts.length} of a long text. Report only problems inside this part. The parts: ${parts.map((_, j) => name(j)).join(' | ')}`);
      const request: OperationRequest = { contractVersion: 'm2-v1', workspaceId, operation: 'audit', provider, model, fullDocument: false, userRequest: [userRequest, outline].filter(Boolean).join('\n\n').slice(0, 4000),
        selections: [{ ...material, range: { start: from + start, end: from + end }, selectedText: material.selectedText.slice(start, end) }] };
      let outcome: Outcome;
      try {
        const response = await api<OperationResponse>('/llm-operation', request);
        outcome = response.result?.operation === 'audit' ? { findings: response.result.findings } : { error: response.execution.error || ['Phần này không có kết quả dùng được.', 'This part gave no usable result.'] };
      } catch (e) { outcome = { error: toMessage(e) }; }
      setDone(previous => ({ ...previous, [i]: outcome }));
    }
    setAt(-1);
  }
  const finished = Object.values(done).filter(o => o.findings).length, found = Object.values(done).reduce((sum, o) => sum + (o.findings?.length || 0), 0), failed = Object.values(done).some(o => o.error);
  return <section className="box" aria-label={L('Kiểm từng phần', 'Check part by part')}>
    <div className="head"><h2>{L('Kiểm từng phần', 'Check part by part')}</h2><strong data-testid="parts-progress">{finished}/{parts.length} {L('phần', parts.length === 1 ? 'part' : 'parts')} · {n(found)} {L('phát hiện', found === 1 ? 'finding' : 'findings')}</strong>
      {at >= 0 ? <button onClick={() => { stop.current = true; }}>{L('Dừng sau phần này', 'Stop after this part')}</button>
        : <button className="go" disabled={!provider || !model || finished === parts.length} onClick={() => void run()}>{failed ? L('Chạy lại phần lỗi', 'Rerun the failed parts') : finished ? L('Chạy tiếp', 'Go on') : `${L('Kiểm', 'Check')} ${parts.length} ${L('phần', parts.length === 1 ? 'part' : 'parts')}`}</button>}</div>
    <p className="pad tight"><small>{L(`Mỗi phần là một lần gọi AI. Hai câu chống nhau ở hai phần khác nhau có thể bị bỏ sót.`, 'Each part is one AI call. Two clashing rules in different parts can be missed.')}</small></p>
    {parts.map((part, i) => <details key={i} open={!!done[i]?.findings?.length || !!done[i]?.error}><summary>{i + 1}. {name(i)} <small>{at === i ? L('đang kiểm…', 'checking…') : done[i]?.error ? L('lỗi', 'failed') : done[i]?.findings ? `${n(done[i].findings!.length)} ${L('phát hiện', 'findings')}` : `${n(part.end - part.start)} ${L('ký tự', 'characters')}`}</small></summary>
      {done[i]?.error && <p role="alert" className="note bad">{say(done[i].error!)}</p>}{done[i]?.findings && <AuditFindings findings={done[i].findings!} />}</details>)}
  </section>;
}
