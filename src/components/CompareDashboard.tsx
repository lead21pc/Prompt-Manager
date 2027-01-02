import React, { useLayoutEffect, useState } from 'react';
import { questionText } from '../differences';
import { copyText } from './clipboard';
import { ExpandButton, usePopout } from './popout';
import AgentBox from './AgentBox';
import BehaviorTest from './BehaviorTest';
import { toMessage } from '../settings';
import type { DocumentComparison } from '../workspace-types';
import { VIEWS } from '../sessions/compare-review-session';
import { useCompareView, Distribution } from './compare-view';
import { CompareOverview } from './CompareOverview';
import { CompareDifferenceList } from './CompareDifferenceList';
import { CompareTechnical } from './CompareTechnical';

export default function CompareDashboard({
  result,
  heads,
  record,
  whole,
}: {
  result: DocumentComparison;
  heads: [React.ReactNode, React.ReactNode];
  record: React.ReactNode;
  whole: React.ReactNode;
}) {
  const {
    L,
    say,
    n,
    lang,
    tab,
    adv,
    agentSaved,
    setAgentSaved,
    a,
    b,
    behaves,
    shownView,
    setView,
    only,
    setOnly,
    focus,
    choice,
    estimate,
    used,
    busy,
    error,
    note,
    setNote,
    counts,
    shown,
    todo,
    calls,
    choose,
    stop,
    ask,
    current,
    agents,
    partial,
    stale,
  } = useCompareView();
  const [pop, setPop] = useState(false),
    shell = usePopout<HTMLElement>(pop, () => setPop(false));
  useLayoutEffect(() => {
    if (shownView !== 'list' || !focus) return;
    shell.current?.querySelector(`[data-id="${focus}"]`)?.scrollIntoView({ block: 'center' });
  }, [shownView, focus]);
  return (
    <section ref={shell} className="dash" data-view={shownView} aria-label={L('Kết quả so sánh', 'Comparison result')}>
      <div className="bar">
        <div className="seg" role="group" aria-label={L('Cách xem', 'View')}>
          {VIEWS.filter(([id]) => (adv || id !== 'tech') && (behaves || id !== 'behavior')).map(([id, name]) => (
            <button key={id} aria-pressed={shownView === id} onClick={() => setView(id)}>
              {say(name)}
            </button>
          ))}
        </div>
        <div className="end">
          {note && (
            <span role="status">
              <small>{say(note)}</small>
            </span>
          )}
          {record}
          <ExpandButton open={pop} name={L('kết quả so sánh', 'the comparison')} toggle={() => setPop(!pop)} />
        </div>
      </div>
      <div className="view">
        {shownView === 'over' ? (
          <CompareOverview />
        ) : shownView === 'list' ? (
          <CompareDifferenceList heads={heads} />
        ) : shownView === 'tech' ? (
          <CompareTechnical result={result} />
        ) : shownView === 'behavior' ? (
          <BehaviorTest />
        ) : (
          whole
        )}
      </div>
      {shownView !== 'full' && shownView !== 'behavior' && (
        <div className="side-col">
          <Distribution
            counts={counts}
            only={only}
            setOnly={kind => {
              setOnly(kind);
              if (kind && shownView !== 'over') setView('list');
            }}
          />
          <AgentBox
            preferences={{ saved: agentSaved, setSaved: setAgentSaved }}
            onChoice={choose}
            estimate={estimate}
            calls={calls}
            used={used}
            active={tab === 'diff'}
          >
            <div className="row">
              {busy ? (
                <button onClick={stop}>{L('Dừng', 'Stop')}</button>
              ) : (
                <button
                  className="go"
                  disabled={!choice || !choice.model.trim() || !shown.length}
                  onClick={() => void ask()}
                >
                  {L(`Hỏi về ${n(todo.length)} chỗ`, `Ask about ${n(todo.length)}`)}
                </button>
              )}
              <button
                disabled={!shown.length}
                onClick={() =>
                  void copyText(questionText(shown, a, b, lang)).then(
                    () => setNote(['Đã sao chép câu hỏi.', 'Question copied.']),
                    e => setNote(toMessage(e)),
                  )
                }
              >
                {L('Sao chép câu hỏi', 'Copy the question')}
              </button>
            </div>
            <p>
              <small>
                {busy
                  ? L('Đang hỏi…', 'Asking…')
                  : choice
                    ? L(
                        'Gửi các chỗ đang lọc kèm hai bản tới agent đã chọn.',
                        'Sends what the filters show, with both versions, to the chosen agent.',
                      )
                    : L(
                        'Không có agent thì sao chép câu hỏi để dán vào bất kỳ chat nào.',
                        'Without an agent, copy the question into any chat.',
                      )}
              </small>
            </p>
            {error && (
              <p role="alert" className="note bad">
                {say(error)}
              </p>
            )}
            {!!current.length && (
              <p>
                <small>
                  {agents.join(', ')}.{' '}
                  {L(
                    'Đây là ý kiến của AI về câu chữ, chưa kiểm chứng hành vi của model.',
                    'This is an AI’s opinion of the wording; how a model behaves has not been tested.',
                  )}
                  {!!partial &&
                    ` ${L(`${n(partial)} ý kiến được viết khi hai bản quá dài để gửi, nên AI chỉ nhận danh sách, không đọc được cả bài; mỗi chỗ ghi rõ điều này.`, `${n(partial)} ${partial === 1 ? 'opinion was' : 'opinions were'} given when both versions were too long to send, so the AI saw only the list and not the whole text; each one says so.`)}`}
                </small>
              </p>
            )}
            {!!stale && (
              <p className="note" role="note" data-testid="stale-opinions">
                <small>
                  {L(
                    `${n(stale)} ý kiến là của lần hỏi trước, khi agent, mức suy luận hoặc lời dặn thêm còn khác. Chúng không được tính trong số liệu; bấm hỏi để hỏi lại.`,
                    `${n(stale)} ${stale === 1 ? 'opinion is' : 'opinions are'} from an earlier ask, under another agent, reasoning level or extra instruction. They are not counted; press ask to ask again.`,
                  )}
                </small>
              </p>
            )}
          </AgentBox>
        </div>
      )}
    </section>
  );
}
