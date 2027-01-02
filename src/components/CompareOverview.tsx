import { DIFFERENCE_KINDS } from '../differences';
import { bySection, headline, MEANING_ORDER, opinions, reviewFirst, rewordingKey } from '../compare-summary';
import { deploymentTargets, measure, targetLimit } from '../instruction-platforms';
import { keep } from '../storage';
import type { Pair } from '../settings';
import { useCompareView, KINDS, MEANINGS, TARGET } from './compare-view';

export function CompareOverview() {
  const {
    L,
    say,
    n,
    limits,
    a,
    b,
    setSection,
    decided,
    setMaybeOnly,
    list,
    setView,
    only,
    setOnly,
    target,
    setTarget,
    byId,
    maybe,
    decide,
    matched,
    quietNote,
    stale,
    goTo,
    why,
    choices,
    sectionName,
  } = useCompareView();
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
}
