import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import React, { useLayoutEffect, useState } from 'react';
import { DIFFERENCE_KINDS, PAIRING, questionText, shapeName } from '../differences';
import type { Difference, DifferenceKind, Meaning } from '../differences';
import {
  bySection,
  count,
  headline,
  MEANING_ORDER,
  opinions,
  patchText,
  reviewFirst,
  rewordingKey,
  sectionOf,
} from '../compare-summary';
import type { Rewording } from '../compare-summary';
import { deploymentTargets, measure, targetLimit } from '../instruction-platforms';
import { copyText } from './clipboard';
import { ExpandButton, usePopout } from './popout';
import AgentBox from './AgentBox';
import BehaviorTest from './BehaviorTest';
import { keep } from '../storage';
import { toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import type { DocumentComparison } from '../workspace-types';
import { VIEWS } from '../sessions/compare-review-session';
import type { From } from '../sessions/compare-review-session';

export const KINDS: Record<DifferenceKind, Pair> = {
  changed: ['Đổi', 'Changed'],
  lost: ['Mất', 'Lost'],
  added: ['Thêm', 'Added'],
  moved: ['Dời chỗ', 'Moved'],
};
const MEANINGS: Record<Meaning, Pair> = {
  same: ['Giữ nguyên', 'Same'],
  weaker: ['Yếu đi', 'Weaker'],
  stronger: ['Mạnh hơn', 'Stronger'],
  different: ['Đổi nghĩa', 'Different'],
  lost: ['Mất', 'Lost'],
  new: ['Mới', 'New'],
  unclear: ['Chưa rõ', 'Unclear'],
};
const PAIRING_KEY = 'pm-pairing',
  TARGET = 'pm-length-target',
  LOG = 'pm-ai-log';
function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const fileName = (path: string) =>
  path
    .split(/[\\/]/)
    .at(-1)
    ?.replace(/\.[^.]+$/, '') || 'text';

/** The ring of kinds. Each kind is also a labelled button with its number, so colour is never the only key. */
function Distribution({
  counts,
  only,
  setOnly,
}: {
  counts: Record<DifferenceKind, number>;
  only: DifferenceKind | '';
  setOnly: (kind: DifferenceKind | '') => void;
}) {
  const { L, say, n } = useUi(),
    total = DIFFERENCE_KINDS.reduce((sum, k) => sum + counts[k], 0),
    shown = only ? counts[only] : total;
  const parts = DIFFERENCE_KINDS.filter(k => counts[k]),
    gap = parts.length > 1 ? 0.045 : 0;
  let start = -Math.PI / 2;
  const arcs = parts.map(kind => {
    const sweep = (counts[kind] / total) * Math.PI * 2,
      from = start + gap / 2,
      to = start + sweep - gap / 2;
    start += sweep;
    const p = (r: number, a: number) => `${(60 + r * Math.cos(a)).toFixed(2)} ${(60 + r * Math.sin(a)).toFixed(2)}`,
      big = to - from > Math.PI ? 1 : 0;
    const d =
      sweep >= Math.PI * 2 - 0.001
        ? 'M60 6a54 54 0 1 1 0 108a54 54 0 1 1 0-108ZM60 32a28 28 0 1 0 0 56a28 28 0 1 0 0-56Z'
        : `M${p(54, from)}A54 54 0 ${big} 1 ${p(54, to)}L${p(28, to)}A28 28 0 ${big} 0 ${p(28, from)}Z`;
    return (
      <path
        key={kind}
        d={d}
        data-kind={kind}
        fillRule="evenodd"
        opacity={!only || only === kind ? 1 : 0.22}
        onClick={() => setOnly(only === kind ? '' : kind)}
      >
        <title>{`${say(KINDS[kind])} ${n(counts[kind])}`}</title>
      </path>
    );
  });
  return (
    <section className="dist" aria-label={L('Phân bố', 'Distribution')}>
      <h2>{L('Phân bố', 'Distribution')}</h2>
      <div className="donut">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <pattern id="pm-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="var(--add)" />
              <rect width="2.2" height="6" fill="#ffffff66" />
            </pattern>
          </defs>
          {total ? arcs : <circle cx="60" cy="60" r="41" fill="none" stroke="var(--line)" strokeWidth="26" />}
          <text x="60" y="68" textAnchor="middle">
            {n(shown)}
          </text>
        </svg>
        <div className="legend" role="group" aria-label={L('Lọc theo loại khác biệt', 'Filter by kind of difference')}>
          {DIFFERENCE_KINDS.map(kind => (
            <button
              key={kind}
              data-kind={kind}
              disabled={!counts[kind]}
              aria-pressed={only === kind}
              onClick={() => setOnly(only === kind ? '' : kind)}
            >
              <i />
              {say(KINDS[kind])} <span>{n(counts[kind])}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Everything about a pair: an overview, the differences, the whole text and, in Advanced mode, the technical details. Mount with a key that names both texts. */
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
  const { reviewModel } = useWorkspaceSession();
  const {
    L,
    say,
    n,
    lang,
    tab,
    adv,
    limits,
    when,
    agentSaved,
    setAgentSaved,
    a,
    b,
    pairing,
    setPairing,
    pattern,
    setPattern,
    section,
    setSection,
    decided,
    maybeOnly,
    setMaybeOnly,
    list,
    unseen,
    quiet,
    behaves,
    shownView,
    setView,
    only,
    setOnly,
    focus,
    setFocus,
    choice,
    estimate,
    used,
    log,
    setLog,
    note2,
    setNote2,
    busy,
    error,
    note,
    setNote,
    preview,
    previewError,
    target,
    setTarget,
    byId,
    earlierOf,
    maybe,
    maybeOf,
    decide,
    join,
    split,
    reject,
    slow,
    regex,
    filtered,
    matched,
    counts,
    shown,
    todo,
    calls,
    choose,
    stop,
    ask,
  } = reviewModel;
  const [pop, setPop] = useState(false),
    shell = usePopout<HTMLElement>(pop, () => setPop(false));
  useLayoutEffect(() => {
    if (shownView !== 'list' || !focus) return;
    shell.current?.querySelector(`[data-id="${focus}"]`)?.scrollIntoView({ block: 'center' });
  }, [shownView, focus]);
  const quietNote = () =>
    quiet > 0 && (
      <div className="note unseen" role="note">
        <p>
          {L(
            `Phép so theo dòng thấy ${n(quiet)} dòng đổi mà danh sách theo câu không tính (A: ${unseen.old.length ? unseen.old.map(n).join(', ') : '–'}; B: ${unseen.new.length ? unseen.new.map(n).join(', ') : '–'}). Thường là dấu đầu mục, khoảng trắng hay cách xuống dòng, nhưng cũng có thể là thứ phép tách câu bỏ qua. Xem “Cả bài” trước khi coi danh sách này là đủ.`,
            `The line diff found ${n(quiet)} changed ${quiet === 1 ? 'line' : 'lines'} that the list of sentences leaves out (A: ${unseen.old.length ? unseen.old.map(n).join(', ') : '–'}; B: ${unseen.new.length ? unseen.new.map(n).join(', ') : '–'}). Usually bullets, spacing or line breaks, but it may be something the sentence split misses. Read “Whole text” before you take this list as complete.`,
          )}
        </p>
        <button onClick={() => setView('full')}>{L('Xem Cả bài', 'Open Whole text')}</button>
      </div>
    );
  const fromText = (f: From) =>
    [
      f.by,
      f.effort && `${L('mức suy luận', 'reasoning')} ${f.effort}`,
      f.full
        ? L('đã đọc cả hai bản', 'read both versions')
        : L('chỉ nhận danh sách, không đọc cả bài', 'saw only the list, not the whole text'),
      f.instruction
        ? `${L('lời dặn thêm', 'extra instruction')}: “${f.instruction}”`
        : L('không có lời dặn thêm', 'no extra instruction'),
    ]
      .filter(Boolean)
      .join(' · ');
  const current = Object.values(byId),
    agents = [...new Set(current.map(a => a.from.by))],
    partial = current.filter(a => !a.from.full).length;
  const stale = list.filter(d => earlierOf(d)).length;
  const goTo = (d: Difference) => {
    setOnly('');
    setSection(null);
    setMaybeOnly(false);
    setFocus(d.id);
    setView('list');
  };
  const why = (r: Rewording): Pair =>
    r.by === 'agent'
      ? [
          'agent trích câu này khi nhận xét luật được viết lại (giữ, yếu đi hoặc mạnh hơn)',
          'the agent quoted this sentence when it called the rule reworded (same, weaker or stronger)',
        ]
      : [`chung ${n(Math.round(r.score * 100))}% số từ`, `${n(Math.round(r.score * 100))}% of the words shared`];
  const choices = (r: Rewording) => (
    <div className="row">
      <button onClick={() => join(r)}>{L('Ghép thành một câu viết lại', 'Join as one reworded sentence')}</button>
      <button onClick={() => reject(r)}>{L('Không phải', 'Not the same rule')}</button>
    </div>
  );
  const text = (d: Difference, side: 'old' | 'new') =>
    d.words
      ? d.words
          .filter(p => (side === 'old' ? !p.added : !p.removed))
          .map((p, i) => (p.added || p.removed ? <mark key={i}>{p.value}</mark> : p.value))
      : side === 'old'
        ? d.oldText
        : d.newText;
  const place = (line?: number, part?: string) =>
    line === undefined ? null : (
      <small>
        {L('dòng', 'line')} {n(line)}
        {part ? ` · ${part}` : ''}
      </small>
    );
  const sectionName = (name: string, other?: boolean) =>
    other ? L('Các phần khác', 'Other sections') : name || L('Trước tiêu đề đầu tiên', 'Before the first heading');

  const overview = () => {
    const rows = bySection(matched),
      most = Math.max(1, ...rows.map(r => r.total)),
      first = reviewFirst(matched),
      told = opinions(list, byId),
      top = Math.max(1, ...MEANING_ORDER.map(m => told.by[m]));
    const limit = targetLimit(target, limits),
      unit = limit?.unit || 'chars',
      sizes = [a, b].map(t => measure(t, unit)),
      units: Pair = unit === 'chars' ? ['ký tự', 'characters'] : ['dòng', 'lines'];
    const delta = sizes[1] - sizes[0];
    return (
      <div className="over" data-testid="overview">
        {quietNote()}
        <section className="sections">
          <h2>{say(headline(matched, n))}</h2>
          <p>
            <small>
              {L(
                'Số chỗ khác nhau theo từng phần. Bấm một phần để xem các chỗ đó; bấm một màu ở ô Phân bố để lọc.',
                'Differences by section. Press a section to see them; press a colour under Distribution to filter.',
              )}
            </small>
          </p>
          {rows.map(row => (
            <button
              key={row.other ? '\u0000' : row.name}
              className="r"
              disabled={row.other}
              onClick={() => {
                setSection(row.name);
                setView('list');
              }}
            >
              <span title={sectionName(row.name, row.other)}>{sectionName(row.name, row.other)}</span>
              <span className="st">
                {DIFFERENCE_KINDS.filter(k => row.counts[k]).map(k => (
                  <i
                    key={k}
                    data-kind={k}
                    data-dim={(only && only !== k) || undefined}
                    style={{ width: `${(row.counts[k] / most) * 100}%` }}
                    title={`${say(KINDS[k])} ${n(row.counts[k])}`}
                  />
                ))}
              </span>
              <b>{n(row.total)}</b>
            </button>
          ))}
        </section>
        <div className="cols">
          <section>
            <h2>{L('Độ dài so với giới hạn', 'Length against a limit')}</h2>
            <select
              aria-label={L('Giới hạn của', 'Limit of')}
              value={target}
              onChange={e => {
                setTarget(e.target.value);
                keep(TARGET, e.target.value);
              }}
            >
              {deploymentTargets
                .filter(t => t.limit)
                .map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
            {limit &&
              sizes.map((size, i) => (
                <div key={i} className="len" data-over={size > limit.max || undefined}>
                  <span>
                    <b>{i ? 'B' : 'A'}</b> {n(size)} / {n(limit.max)} {say(units)}
                    {size > limit.max ? ` · ${L('vượt', 'over by')} ${n(size - limit.max)}` : ''}
                  </span>
                  <span className="meter">
                    <i style={{ width: `${Math.min(100, (size / limit.max) * 100)}%` }} />
                  </span>
                </div>
              ))}
            <p>
              <small>
                {delta === 0
                  ? L('Hai bản dài bằng nhau.', 'Both versions are the same length.')
                  : L(
                      `B ${delta < 0 ? 'ngắn' : 'dài'} hơn A ${n(Math.abs(delta))} ${units[0]}.`,
                      `B is ${n(Math.abs(delta))} ${units[1]} ${delta < 0 ? 'shorter' : 'longer'} than A.`,
                    )}
                {limit?.kind === 'advice' &&
                  ` ${L('Đây là mức khuyên, không phải giới hạn cứng.', 'This is advice, not a hard limit.')}`}
              </small>
            </p>
            <h2>{L('Nên xem trước', 'Read these first')}</h2>
            {first.length ? (
              <ul className="first">
                {first.map(({ difference: d, reason }) => (
                  <li key={d.id}>
                    <button data-kind={d.kind} onClick={() => goTo(d)}>
                      <small>{say(reason)}</small>
                      {d.kind === 'added' ? d.newText : d.oldText}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                <small>{L('Không có câu mất hay câu viết lại nào.', 'No sentence was lost or reworded.')}</small>
              </p>
            )}
          </section>
          <section>
            <h2>{L('Ý kiến của agent', 'What the agent says')}</h2>
            {told.asked ? (
              <>
                <div className="opinions">
                  {MEANING_ORDER.filter(m => told.by[m]).map(m => (
                    <div key={m} className="r">
                      <span>{say(MEANINGS[m])}</span>
                      <span className="st">
                        <i style={{ width: `${(told.by[m] / top) * 100}%` }} />
                      </span>
                      <b>{n(told.by[m])}</b>
                    </div>
                  ))}
                </div>
                <p>
                  <small>
                    {L(
                      `Đã hỏi ${n(told.asked)} / ${n(list.length)} chỗ.`,
                      `Asked about ${n(told.asked)} of ${n(list.length)}.`,
                    )}
                    {told.kept
                      ? ` ${L(`${n(told.kept)} câu “mất” được agent nhận xét là vẫn giữ ở B, kèm câu trích có thật trong B. Câu trích có thật chưa chứng minh yêu cầu cũ còn nguyên; hãy tự đọc.`, `For ${n(told.kept)} “lost” ${told.kept === 1 ? 'sentence' : 'sentences'} the agent says the rule is kept in B, quoting a sentence that is really in B. A real quote does not prove the old demand survives; read it yourself.`)}`
                      : ''}
                    {told.quotedOnly
                      ? ` ${L(`${n(told.quotedOnly)} câu “mất” khác có câu trích trong B nhưng agent nhận xét là yếu đi, đổi nghĩa hoặc chưa rõ, nên không được tính là còn giữ.`, `${n(told.quotedOnly)} other “lost” ${told.quotedOnly === 1 ? 'sentence comes' : 'sentences come'} with a quote from B, but the agent calls ${told.quotedOnly === 1 ? 'it' : 'them'} weaker, different or unclear, so ${told.quotedOnly === 1 ? 'it is' : 'they are'} not counted as kept.`)}`
                      : ''}{' '}
                    {L(
                      'Đây là ý kiến về câu chữ, chưa kiểm chứng hành vi của model.',
                      'This is an opinion of the wording; how a model behaves has not been tested.',
                    )}
                  </small>
                </p>
              </>
            ) : stale ? (
              <p>
                <small>
                  {L(
                    `Chưa có ý kiến nào theo agent, mức suy luận và lời dặn thêm đang chọn. ${n(stale)} ý kiến của lần hỏi trước không được tính.`,
                    `No opinion yet under the agent, reasoning level and extra instruction now chosen. ${n(stale)} from an earlier ask ${stale === 1 ? 'does' : 'do'} not count.`,
                  )}
                </small>
              </p>
            ) : (
              <p>
                <small>
                  {L(
                    'Chưa hỏi. Bấm nút ở ô Agent để nghe ý kiến của agent về từng chỗ: câu nào có thể đã mất nghĩa, câu nào có vẻ chỉ được viết lại.',
                    'Not asked yet. Use the Agent box for an agent’s opinion on each place: which sentences may have lost their meaning, and which seem only reworded.',
                  )}
                </small>
              </p>
            )}
            <h2>{L('Có thể chỉ là viết lại', 'Perhaps only reworded')}</h2>
            {maybe.length ? (
              <>
                <p>
                  <small>
                    {L(
                      `${n(maybe.length)} cặp câu Mất và Thêm có thể là một luật được viết lại. Ghép cặp nào đúng. Các câu còn lại chưa tìm được đối ứng; cần đọc lại trước khi kết luận yêu cầu đã mất.`,
                      `${n(maybe.length)} ${maybe.length === 1 ? 'pair' : 'pairs'} of a lost and an added sentence may be one rule reworded. Join the ones that are. The sentences left have no counterpart found yet; read them again before you conclude that a demand was lost.`,
                    )}
                  </small>
                </p>
                <ul className="maybe-list">
                  {maybe.slice(0, 3).map(r => (
                    <li key={rewordingKey(r)} data-by={r.by}>
                      <small>{say(why(r))}</small>
                      <button className="quote" data-kind="lost" onClick={() => goTo(r.lost)}>
                        <b>A</b>
                        {r.lost.oldText}
                      </button>
                      <button className="quote" data-kind="added" onClick={() => goTo(r.added)}>
                        <b>B</b>
                        {r.added.newText}
                      </button>
                      {choices(r)}
                    </li>
                  ))}
                </ul>
                {maybe.length > 3 && (
                  <button
                    onClick={() => {
                      setOnly('');
                      setSection(null);
                      setMaybeOnly(true);
                      setView('list');
                    }}
                  >
                    {L(`Duyệt cả ${n(maybe.length)} cặp`, `Review all ${n(maybe.length)} pairs`)}
                  </button>
                )}
              </>
            ) : (
              <p>
                <small>
                  {L(
                    'Không còn cặp câu Mất và Thêm nào giống nhau đủ để nghi là viết lại.',
                    'No lost and added sentences are alike enough to suspect a rewording.',
                  )}
                </small>
              </p>
            )}
            {(!!decided.join.length || !!decided.no.length) && (
              <p>
                <small>
                  {L(
                    `Bạn đã ghép ${n(decided.join.length)} cặp, bỏ ${n(decided.no.length)} cặp.`,
                    `Pairs joined: ${n(decided.join.length)}; turned down: ${n(decided.no.length)}.`,
                  )}
                </small>{' '}
                {!!decided.no.length && (
                  <button onClick={() => decide({ ...decided, no: [] })}>
                    {L('Hiện lại các cặp đã bỏ', 'Show the turned-down pairs again')}
                  </button>
                )}
              </p>
            )}
          </section>
        </div>
      </div>
    );
  };

  const differenceList = () => (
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

  const technical = () => {
    const names = [result.left, result.right].map(s =>
      s.kind === 'text' ? L('văn bản dán', 'pasted text') : s.relativePath,
    );
    const report = () =>
      JSON.stringify(
        {
          app: 'Prompt Manager',
          made: new Date().toISOString(),
          pairing,
          a: { path: result.left.relativePath || null, source: result.left.kind, sha256: result.left.contentHash },
          b: { path: result.right.relativePath || null, source: result.right.kind, sha256: result.right.contentHash },
          joined: decided.join,
          counts: count(list),
          differences: list.map(({ words: _words, ...d }) => ({
            ...d,
            section: sectionOf(d),
            ...(byId[d.id] ? { agent: (({ of: _of, ...said }) => said)(byId[d.id]) } : {}),
          })),
          agents,
        },
        null,
        2,
      );
    const done = (m: Message) => setNote(m),
      failed = (e: unknown) => setNote(toMessage(e));
    return (
      <div className="technical" data-testid="technical">
        <section>
          <h2>{L('Cách ghép câu', 'How sentences are paired')}</h2>
          <label>
            <span>
              {L('Ngưỡng giống nhau', 'How alike')}: <b>{n(Math.round(pairing * 100))}%</b>
            </span>
            <input
              type="range"
              min={PAIRING.min * 100}
              max={PAIRING.max * 100}
              step={5}
              value={Math.round(pairing * 100)}
              onChange={e => {
                const v = Number(e.target.value) / 100;
                setPairing(v);
                keep(PAIRING_KEY, v);
              }}
            />
          </label>
          <p>
            <small>
              {L(
                'Hai câu chung từ ít nhất ngần này thì tính là một câu được viết lại (Đổi); thấp hơn thì là một câu Mất và một câu Thêm. Mặc định 50%. Câu bạn tự ghép thì luôn là Đổi.',
                'Two sentences that share at least this many words count as one reworded sentence (Changed); below it, one Lost and one Added. The default is 50%. Sentences you joined are always Changed.',
              )}
            </small>
          </p>
          <label>
            {L('Lọc bằng regex', 'Filter with a regex')}
            <input
              value={pattern}
              spellCheck={false}
              placeholder="\b(never|always|must)\b"
              onChange={e => setPattern(e.target.value)}
              aria-invalid={regex === undefined || undefined}
            />
          </label>
          {filtered.error && (
            <p role="alert" className="note bad">
              {say(filtered.error)}
            </p>
          )}
          <p>
            <small>
              {regex === undefined ? (
                <span role="alert">
                  {slow
                    ? L(
                        'Một nhóm lặp lại có lặp hoặc có lựa chọn bên trong, như (a+)+, có thể làm treo app; viết lại không lặp nhóm.',
                        'A repeated group that repeats or has alternatives inside, as in (a+)+, can freeze the app; write it without repeating the group.',
                      )
                    : L('Biểu thức chưa hợp lệ.', 'The expression is not valid.')}
                </span>
              ) : regex ? (
                L(
                  `Khớp ${n(matched.length)} / ${n(list.length)} chỗ, trên câu của A hoặc B, không phân biệt hoa thường.`,
                  `Matches ${n(matched.length)} of ${n(list.length)}, in the sentence of A or B, ignoring case.`,
                )
              ) : (
                L(
                  'Áp dụng cho Tổng quan, Khác biệt và những gì gửi cho agent.',
                  'Applies to the Overview, the Differences and what is sent to the agent.',
                )
              )}
            </small>
          </p>
        </section>
        <section>
          <h2>
            {L('Request sẽ gửi', 'The request to send')}
            {calls > 1 && ` · ${L('lần', 'call')} 1/${n(calls)}`}
          </h2>
          <label>
            {L('Lời dặn thêm cho agent', 'Extra instruction for the agent')}
            <textarea
              rows={2}
              value={note2}
              placeholder={L('Viết explanation bằng tiếng Việt.', 'Write every explanation in English.')}
              onChange={e => setNote2(e.target.value)}
            />
          </label>
          {!choice ? (
            <p>
              <small>
                {L('Chọn một agent ở ô bên phải để xem request.', 'Choose an agent on the right to see the request.')}
              </small>
            </p>
          ) : previewError ? (
            <p role="alert" className="note bad">
              {say(previewError)}
            </p>
          ) : !preview ? (
            <p>
              <small>{L('Đang dựng request…', 'Building the request…')}</small>
            </p>
          ) : (
            <>
              {preview.command && (
                <>
                  <p>
                    <small>
                      {L('Lệnh chạy trong một thư mục trống', 'The command, run in an empty folder')}
                      {preview.command.systemFile
                        ? `, ${L('có file', 'with the file')} ${preview.command.systemFile}`
                        : ''}
                      {preview.command.env.length
                        ? `, ${L('biến môi trường', 'environment')} ${preview.command.env.join(', ')}=1`
                        : ''}
                      . {L('Lời hỏi đi qua stdin', 'The prompt goes through stdin')} ({preview.command.stdin}).
                    </small>
                  </p>
                  <pre tabIndex={0} aria-label={L('Lệnh', 'Command')}>
                    {preview.command.line}
                  </pre>
                </>
              )}
              <p>
                <small>
                  {L('Chỉ dẫn hệ thống', 'System instruction')} · ≈ {n(preview.inputTokens)}{' '}
                  {L('token vào, tính cả phần công cụ tự thêm', 'input tokens, with what the tool adds')}
                </small>
              </p>
              <pre tabIndex={0} aria-label={L('Chỉ dẫn hệ thống', 'System instruction')}>
                {preview.system}
              </pre>
              <p>
                <small>{L('Nội dung', 'Content')}</small>
              </p>
              <pre tabIndex={0} aria-label={L('Nội dung request', 'Request content')}>
                {preview.content}
              </pre>
              <div className="row">
                <button
                  onClick={() =>
                    void copyText(
                      `${preview.command ? `${preview.command.line}\n\n` : ''}${preview.system}\n\n${preview.content}`,
                    ).then(() => done(['Đã sao chép request.', 'Request copied.']), failed)
                  }
                >
                  {L('Sao chép request', 'Copy the request')}
                </button>
              </div>
            </>
          )}
        </section>
        <section>
          <div className="row">
            <h2>{L('Nhật ký gọi AI', 'AI call log')}</h2>
            {!!log.length && (
              <button
                onClick={() => {
                  setLog([]);
                  keep(LOG, []);
                }}
              >
                {L('Xoá nhật ký', 'Clear the log')}
              </button>
            )}
          </div>
          {log.length ? (
            <div className="scroll-x">
              <table className="calls">
                <thead>
                  <tr>
                    <th>{L('Lúc', 'When')}</th>
                    <th>Model</th>
                    <th>{L('Mức', 'Level')}</th>
                    <th>{L('Chỗ', 'Items')}</th>
                    <th>{L('Vào', 'In')}</th>
                    <th>{L('Ra', 'Out')}</th>
                    <th>Reasoning</th>
                    <th>{L('Giây', 'Seconds')}</th>
                    <th>{L('Kết quả', 'Result')}</th>
                  </tr>
                </thead>
                <tbody>
                  {log.map((c, i) => (
                    <tr key={i} data-failed={!!c.error || undefined}>
                      <td>{when(c.at)}</td>
                      <td>
                        {c.provider}/{c.model}
                      </td>
                      <td>{c.effort || '–'}</td>
                      <td>{n(c.items)}</td>
                      <td>{n(c.input)}</td>
                      <td>{n(c.output)}</td>
                      <td>{n(c.reasoning)}</td>
                      <td>
                        {(c.ms / 1000).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 })}
                      </td>
                      <td>{c.error ? say(c.error) : L('đạt', 'ok')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              <small>
                {L(
                  'Chưa có lần gọi nào. Nhật ký chỉ ghi số liệu, không ghi nội dung prompt, và nằm trên máy này.',
                  'No calls yet. The log keeps numbers only, never the text of a prompt, and stays on this computer.',
                )}
              </small>
            </p>
          )}
        </section>
        <section>
          <h2>{L('Xuất', 'Export')}</h2>
          <div className="row">
            <button
              onClick={() =>
                save(
                  `${fileName(names[0])}-vs-${fileName(names[1])}.patch`,
                  'text/x-diff',
                  patchText(a, b, names[0], names[1]),
                )
              }
            >
              {L('Xuất .patch', 'Export .patch')}
            </button>
            <button
              onClick={() => save(`${fileName(names[0])}-vs-${fileName(names[1])}.json`, 'application/json', report())}
            >
              {L('Xuất báo cáo JSON', 'Export a JSON report')}
            </button>
            <button
              onClick={() =>
                void copyText(
                  `A ${result.left.contentHash}  ${names[0]}\nB ${result.right.contentHash}  ${names[1]}`,
                ).then(() => done(['Đã chép SHA-256.', 'SHA-256 copied.']), failed)
              }
            >
              {L('Chép SHA-256 của A và B', 'Copy the SHA-256 of A and B')}
            </button>
          </div>
          <p>
            <small>
              {L(
                'File .patch đọc được bằng git apply. Báo cáo JSON có các chỗ khác biệt, ngưỡng ghép, mã SHA-256 và câu trả lời của agent nếu đã hỏi.',
                'git apply reads the .patch file. The JSON report holds the differences, the pairing threshold, the SHA-256 codes and the agent’s answers if you asked.',
              )}
            </small>
          </p>
        </section>
      </div>
    );
  };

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
          overview()
        ) : shownView === 'list' ? (
          differenceList()
        ) : shownView === 'tech' ? (
          technical()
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
