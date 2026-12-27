import React, { useState } from 'react';
import { copyText } from './clipboard';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import { QUESTIONS, measurePrompt } from '../prompt-check';
import { scanCheck } from '../check-sets';
import type { Check } from '../check-sets';

type Answers = Record<string, { ok: boolean; note: string }>;
const read = (key: string): Answers => {
  try { const value = JSON.parse(localStorage.getItem(key) || '{}'); return Object.fromEntries(Object.entries(value).filter(([, a]: any) => typeof a?.ok === 'boolean' && typeof a.note === 'string')) as Answers; }
  catch { return {}; }
};
type Question = { id: string; ask: Message; look: Message; check?: Check };
/** Checking by hand, without any model. Mount with key={id}: answers belong to one exact text and are found again when it is checked again.
 * With a set of the person's own checks, those are the questions, and their answers are kept apart from the app's. */
export default function ManualCheck({ id, name, text, other, set }: { id: string; name: string; text: string; other?: string; set?: { key: string; checks: Check[] } }) {
  const { L, say, n } = useUi(), key = set ? `manual-check-${set.key}-${id}` : `manual-check-${id}`;
  const [answers, setAnswers] = useState<Answers>(() => read(key)), [note, setNote] = useState<Message>('');
  const facts = measurePrompt(text), questions: Question[] = set ? set.checks.map(c => ({ id: c.id, ask: c.ask, look: c.look, check: c })) : QUESTIONS.filter(q => !q.pair || other !== undefined);
  const done = questions.filter(q => answers[q.id]).length, problems = questions.filter(q => answers[q.id]?.ok === false).length;
  function answer(question: string, value?: Answers[string]) {
    const { [question]: _, ...rest } = answers, next = value ? { ...rest, [question]: value } : rest;
    setAnswers(next); setNote('');
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { setNote(['Không lưu được kết quả trên máy này; hãy sao chép trước khi đóng.', 'The result could not be stored on this computer; copy it before closing.']); }
  }
  const report = () => [`# ${L('Kiểm tra thủ công', 'Manual check')}: ${name}`, '',
    ...questions.map(q => { const a = answers[q.id]; return `- [${a ? 'x' : ' '}] ${say(q.ask)}: ${!a ? L('chưa xem', 'not checked') : a.ok ? L('ổn', 'fine') : `${L('CÓ VẤN ĐỀ', 'PROBLEM')}${a.note.trim() ? `. ${a.note.trim()}` : ''}`}`; }), '',
    L('Kiểm trên câu chữ. Chưa chạy thử trên model nào.', 'Checked by reading the wording. Not run on any model.')].join('\n');
  const at = (lines: number[]) => `${L('dòng', lines.length === 1 ? 'line' : 'lines')} ${lines.slice(0, 12).join(', ')}${lines.length > 12 ? '…' : ''}`;
  return <section className="box" aria-label={L('Tự kiểm tra', 'Check by hand')}>
    <div className="head"><h2>{name}</h2><strong>{done}/{questions.length} {L('đã xem', 'checked')}{!!problems && ` · ${problems} ${L('vấn đề', problems === 1 ? 'problem' : 'problems')}`}</strong>
      {note && <span role="status">{say(note)}</span>}
      <button disabled={!done} onClick={() => void copyText(report()).then(() => setNote(['Đã sao chép kết quả.', 'Result copied.']), e => setNote(toMessage(e)))}>{L('Sao chép kết quả', 'Copy the result')}</button></div>
    <div className="pad tight" data-testid="prompt-measures">
      <p><strong>{L('App đo được', 'Measured by the app')}:</strong> {n(facts.chars)} {L('ký tự', 'characters')}, {n(facts.lines)} {L('dòng', 'lines')}.</p>
      {!!facts.blanks.length && <p>{L('Chỗ có vẻ chưa điền', 'Places that look unfilled')}: {facts.blanks.slice(0, 12).join(' ')}{facts.blanks.length > 12 ? '…' : ''}</p>}
      {facts.repeated.slice(0, 5).map(r => <p key={r.text}>{L('Câu lặp lại', 'Repeated')} ({at(r.lines)}): “{r.text.slice(0, 120)}{r.text.length > 120 ? '…' : ''}”</p>)}
      {!!facts.absolutes.length && <p>{L('Có “luôn” hoặc “không bao giờ”', 'Contains “always” or “never”')}: {at(facts.absolutes)}</p>}
    </div>
    <ul className="questions">{questions.map(q => {
      const a = answers[q.id];
      const scan = q.check && (q.check.must.length || q.check.never.length) ? scanCheck(q.check, text) : null;
      return <li key={q.id} data-question={q.id}><div><strong>{say(q.ask)}</strong>{q.look && <small>{say(q.look)}</small>}
        {scan && <small className="scan" data-missing={scan.missing.length || scan.forbidden.length || undefined}>{L('App soi được', 'Found by the app')}: {[
          ...scan.found.map(f => `“${f.word}” ${at(f.lines)}`),
          ...(scan.missing.length ? [L(`không thấy từ nào trong: ${scan.missing.join(', ')}`, `none of: ${scan.missing.join(', ')}`)] : []),
          ...scan.forbidden.map(f => L(`có từ cấm “${f.word}” ở ${at(f.lines)}`, `the forbidden “${f.word}” on ${at(f.lines)}`))].join(' · ')}</small>}</div>
        <div className="seg" role="group" aria-label={say(q.ask)}><button aria-pressed={a?.ok === true} onClick={() => answer(q.id, a?.ok === true ? undefined : { ok: true, note: a?.note || '' })}>{L('Ổn', 'Fine')}</button>
          <button aria-pressed={a?.ok === false} onClick={() => answer(q.id, a?.ok === false ? undefined : { ok: false, note: a?.note || '' })}>{L('Có vấn đề', 'Problem')}</button></div>
        {a?.ok === false && <input aria-label={`${L('Ghi chú', 'Note')}: ${say(q.ask)}`} placeholder={L('Ở đâu, và nên sửa thế nào', 'Where, and how to fix it')} value={a.note} onChange={e => answer(q.id, { ok: false, note: e.target.value })} />}</li>;
    })}</ul>
  </section>;
}
