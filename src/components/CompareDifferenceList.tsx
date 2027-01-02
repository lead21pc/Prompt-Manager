import React from 'react';
import { shapeName } from '../differences';
import { useCompareView, KINDS, MEANINGS } from './compare-view';

export function CompareDifferenceList({ heads }: { heads: [React.ReactNode, React.ReactNode] }) {
  const {
    L,
    say,
    n,
    lang,
    pattern,
    setPattern,
    section,
    setSection,
    maybeOnly,
    setMaybeOnly,
    list,
    focus,
    byId,
    earlierOf,
    maybeOf,
    split,
    regex,
    shown,
    quietNote,
    fromText,
    why,
    choices,
    text,
    place,
    sectionName,
  } = useCompareView();
  return (
    <>
      {(section !== null || regex || maybeOnly) && (
        <div className="filters" role="status">
          {maybeOnly && (
            <button onClick={() => setMaybeOnly(false)}>
              {L('Chỉ cặp có thể là viết lại', 'Only possible rewordings')} ×
            </button>
          )}
          {section !== null && (
            <button
              onClick={() => setSection(null)}
              aria-label={`${L('Bỏ lọc phần', 'Clear the section filter')} ${sectionName(section)}`}
            >
              {L('Phần', 'Section')}: {sectionName(section)} ×
            </button>
          )}
          {regex && (
            <button onClick={() => setPattern('')} aria-label={L('Bỏ lọc regex', 'Clear the regex filter')}>
              regex /{pattern}/ ×
            </button>
          )}
          <small>{L(`${n(shown.length)} / ${n(list.length)} chỗ`, `${n(shown.length)} of ${n(list.length)}`)}</small>
        </div>
      )}
      {!!list.length && quietNote()}
      <div className="heads">
        <span />
        {heads.map((head, i) => (
          <div key={i}>
            <b>{i ? 'B' : 'A'}</b>
            <div>{head}</div>
          </div>
        ))}
      </div>
      <div
        className="differences"
        data-testid="differences"
        tabIndex={0}
        role="group"
        aria-label={L('Các chỗ khác nhau', 'Differences')}
      >
        {!list.length && (
          <p className="pad">
            {L(
              'Câu chữ hai bản giống nhau. Khác biệt về ký hiệu gạch đầu dòng, khoảng trắng hay cách xuống dòng chỉ hiện ở “Cả bài”.',
              'The wording is the same. Differences in bullets, spacing or line breaks show only under “Whole text”.',
            )}
          </p>
        )}
        {!!list.length && !shown.length && (
          <p className="pad">{L('Không có chỗ nào khớp bộ lọc.', 'Nothing matches the filter.')}</p>
        )}
        {shown.map(d => {
          const answer = byId[d.id],
            old = earlierOf(d),
            r = maybeOf.get(d.id);
          return (
            <article key={d.id} data-id={d.id} data-kind={d.kind} data-current={focus === d.id || undefined}>
              <strong>
                {say(KINDS[d.kind])}
                {d.joined && <small>{L('bạn ghép', 'joined by you')}</small>}
              </strong>
              <div>
                {place(d.oldLine, d.oldSection)}
                {text(d, 'old')}
              </div>
              <div>
                {place(d.newLine, d.newSection)}
                {text(d, 'new')}
              </div>
              {d.oldShape && d.newShape && (
                <p className="shape">
                  <small>
                    {L('Vị trí trong dàn ý đổi', 'Its place in the outline changed')}: {shapeName(d.oldShape, lang)} →{' '}
                    {shapeName(d.newShape, lang)}.{' '}
                    {L(
                      'Một luật rời khỏi điều kiện phía trên có thể đổi phạm vi dù câu chữ giữ nguyên.',
                      'A rule that leaves the condition above it can change its reach even with the same words.',
                    )}
                  </small>
                </p>
              )}
              {answer && (
                <p data-meaning={answer.meaning}>
                  <b>{say(MEANINGS[answer.meaning])}.</b> {answer.explanation}
                  {answer.quote && answer.quoteVerified && <q>{answer.quote}</q>}
                  {!answer.quoteVerified && (
                    <small>
                      {L(
                        'AI chưa dẫn được nguyên văn câu giữ luật này; hãy tự tìm trước khi tin.',
                        'The AI did not quote a real sentence that keeps this rule; look for it yourself before you trust this.',
                      )}
                    </small>
                  )}
                  <small className="from" data-testid="opinion-from">
                    {fromText(answer.from)}
                  </small>
                </p>
              )}
              {old && (
                <p className="earlier" role="note" data-earlier={old.meaning}>
                  <small>
                    {L(
                      `Ý kiến của lần hỏi trước (${fromText(old.from)}): ${say(MEANINGS[old.meaning]).toLowerCase()}. Từ đó agent, mức suy luận hoặc lời dặn thêm đã đổi, nên ý kiến này không được tính; hãy hỏi lại.`,
                      `An earlier answer (${fromText(old.from)}): ${say(MEANINGS[old.meaning]).toLowerCase()}. The agent, reasoning level or extra instruction has changed since, so it does not count; ask again.`,
                    )}
                  </small>
                </p>
              )}
              {r && d.kind === 'lost' && (
                <div className="maybe">
                  <small>
                    {L(
                      `Có thể đã viết lại thành câu ở B dòng ${n(r.added.newLine!)}`,
                      `Perhaps reworded as the sentence on line ${n(r.added.newLine!)} of B`,
                    )}{' '}
                    · {say(why(r))}
                  </small>
                  <q>{r.added.newText}</q>
                  {choices(r)}
                </div>
              )}
              {r && d.kind === 'added' && (
                <div className="maybe">
                  <small>
                    {L(
                      `Có thể là bản viết lại của câu ở A dòng ${n(r.lost.oldLine!)}`,
                      `Perhaps a rewording of the sentence on line ${n(r.lost.oldLine!)} of A`,
                    )}{' '}
                    · {say(why(r))}
                  </small>
                </div>
              )}
              {d.joined && (
                <div className="maybe">
                  <small>
                    {L(
                      'Bạn đã ghép câu Mất và câu Thêm này thành một câu viết lại.',
                      'You joined this lost and this added sentence as one reworded sentence.',
                    )}
                  </small>
                  <div className="row">
                    <button onClick={() => split(d)}>{L('Tách ra', 'Split them again')}</button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
