import React, { useState } from 'react';
import { copyText } from './clipboard';
import { FAQ, GUIDES, PROJECTS, PROJECT_NOTES, PROJECT_ROWS } from '../library';
import { toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';

export default function Library() {
  const { L, say } = useUi();
  const [page, setPage] = useState('changelog'),
    [note, setNote] = useState<Message>('');
  const pages: [string, Pair][] = [
    ...GUIDES.map(g => [g.id, g.name] as [string, Pair]),
    ['projects', ['Ba dự án mẫu', 'Three example projects']],
    ['faq', ['Hỏi đáp', 'Questions']],
  ];
  const guide = GUIDES.find(g => g.id === page);
  return (
    <div className="stack" data-testid="library">
      <div className="seg" role="group" aria-label={L('Chủ đề', 'Topics')}>
        {pages.map(([id, name]) => (
          <button
            key={id}
            aria-pressed={page === id}
            onClick={() => {
              setPage(id);
              setNote('');
            }}
          >
            {say(name)}
          </button>
        ))}
      </div>
      {guide && (
        <div className={guide.template ? 'two even' : 'stack'}>
          <section className="box pad" aria-label={say(guide.name)}>
            <h2>{say(guide.name)}</h2>
            <p>{say(guide.lead)}</p>
            <ol className="steps-list">
              {guide.steps.map(([title, text]) => (
                <li key={title[0]}>
                  <strong>{say(title)}</strong>
                  <p>{say(text)}</p>
                </li>
              ))}
            </ol>
            {guide.reading && <p className="note">{say(guide.reading)}</p>}
          </section>
          {guide.template && (
            <section className="box" aria-label={L('Khung để chép', 'Outline to copy')}>
              <div className="head">
                <h2>{L('Khung để chép', 'Outline to copy')}</h2>
                {note && <span role="status">{say(note)}</span>}
                <button
                  onClick={() =>
                    void copyText(say(guide.template!)).then(
                      () => setNote(['Đã sao chép.', 'Copied.']),
                      e => setNote(toMessage(e)),
                    )
                  }
                >
                  {L('Sao chép', 'Copy')}
                </button>
              </div>
              <div className="pad">
                <pre>{say(guide.template)}</pre>
              </div>
            </section>
          )}
        </div>
      )}
      {page === 'projects' && (
        <>
          <section className="box">
            <div className="pad">
              <h2>{L('Ba CI dự án viết trên cùng một core', 'Three project CIs written on the same core')}</h2>
              <p>
                {L(
                  'Bảng này mô tả cấu trúc ba bản do tác giả của app viết cho ChatGPT Project. Nó không trích nguyên văn. Nhận xét dựa trên câu chữ, chưa đo hành vi của model.',
                  'This table describes how three CIs, written by the author of this app for ChatGPT Projects, are built. It quotes none of them. The notes come from reading the text; model behaviour was not measured.',
                )}
              </p>
            </div>
            <div className="scroll-x">
              <table className="compare">
                <thead>
                  <tr>
                    <td />
                    {PROJECTS.map(p => (
                      <th key={p.name} scope="col">
                        {p.name}
                        <small>
                          {L('dựa trên', 'based on')} {p.base}
                        </small>
                        <small>{say(p.job)}</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PROJECT_ROWS.map((row, i) => (
                    <tr key={row[0]}>
                      <th scope="row">{say(row)}</th>
                      {PROJECTS.map(p => (
                        <td key={p.name}>{say(p.rows[i])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="two even">
            {PROJECT_NOTES.map(([title, text]) => (
              <section key={title[0]} className="box pad">
                <h2>{say(title)}</h2>
                <p>{say(text)}</p>
              </section>
            ))}
          </div>
        </>
      )}
      {page === 'faq' && (
        <section className="box">
          {FAQ.map(([question, answer], i) => (
            <details key={question[0]} open={i === 0}>
              <summary>{say(question)}</summary>
              <p>{say(answer)}</p>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
