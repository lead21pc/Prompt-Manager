import { useDeferredValue, useMemo } from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import InstructionPreview from './InstructionPreview';
import ApiRequestCopy from './ApiRequestCopy';
import { PhysicalDiff } from './PhysicalDiff';
import { isUsable } from './PromptAIIntegration';
import { copyText } from './clipboard';
import { similarRules, splitSections } from '../sections';
import { toMessage, useUi } from '../settings';
import type { Pair } from '../settings';

export function Outline({ value, goLine }: { value: string; goLine: (line: number) => void }) {
  const { L, n } = useUi(),
    settled = useDeferredValue(value);
  const sections = useMemo(() => splitSections(settled), [settled]),
    similar = useMemo(() => similarRules(settled), [settled]);
  const longest = Math.max(1, ...sections.map(s => s.end - s.start));
  return (
    <div className="scroll">
      <ul className="outline">
        {sections.map(s => (
          <li key={s.start}>
            <button style={{ paddingLeft: `${Math.max(0, s.level - 1) * 18 + 12}px` }} onClick={() => goLine(s.line)}>
              <span>{s.title || L('(phần chưa có tiêu đề)', '(text without a heading)')}</span>
              <meter max={longest} value={s.end - s.start} aria-hidden="true" />
              <small>
                {n(s.end - s.start)} {L('ký tự', 'characters')}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <section className="pad" aria-label={L('Câu giống nhau', 'Similar rules')}>
        <h2>
          {L('Câu giống nhau', 'Similar rules')} · {n(similar.length)}
        </h2>
        <p>
          <small>
            {similar.length
              ? L(
                  'So theo từ ngữ. Hai câu giống nhau có thể đều cần; hai câu chống nhau có thể dùng từ khác hẳn.',
                  'Compared by wording. Two similar rules may both be needed, and two clashing rules may share no words.',
                )
              : L('Không có hai câu nào trùng phần lớn từ ngữ.', 'No two rules share most of their words.')}
          </small>
        </p>
        {similar.slice(0, 40).map((pair, i) => (
          <div key={i} className="finding">
            <p>
              <strong>
                {pair.same ? L('Trùng nguyên câu', 'Same rule twice') : L('Gần giống', 'Nearly the same')}
              </strong>
            </p>
            {[pair.a, pair.b].map(rule => (
              <button key={rule.line} className="rule" onClick={() => goLine(rule.line)}>
                <small>
                  {L('Dòng', 'Line')} {rule.line}
                  {rule.section && ` · ${rule.section}`}
                </small>
                {rule.text}
              </button>
            ))}
          </div>
        ))}
        {similar.length > 40 && (
          <p>
            <small>{L('Chỉ hiện 40 cặp đầu.', 'Only the first 40 pairs are shown.')}</small>
          </p>
        )}
      </section>
    </div>
  );
}

type Pane = 'fill' | 'run' | 'outline' | 'preview';
const PANES: Record<Pane, Pair> = {
  fill: ['Điền biến', 'Fill blanks'],
  run: ['Chạy thử', 'Trial run'],
  outline: ['Dàn ý', 'Outline'],
  preview: ['Xem trước', 'Preview'],
};
/** Views read one per-document session; mounting another view does not create another runner. */
export default function SidePane({
  documentId,
  path,
  value,
  goLine,
}: {
  documentId: string;
  path: string;
  value: string;
  goLine: (line: number) => void;
}) {
  const { promptModel } = useWorkspaceSession();
  const {
    kind,
    L,
    say,
    n,
    adv,
    panes,
    pane,
    setPick,
    work,
    note,
    setNote,
    providers,
    provider,
    setProvider,
    model,
    setModel,
    busy,
    error,
    diff,
    names,
    current,
    filled,
    left,
    update,
    edit,
    run,
    expected,
    usable,
    has,
    compareAnswers,
  } = promptModel;
  return (
    <div className="box side-pane">
      <div className="bar">
        <div className="seg" role="group" aria-label={L('Phần bên cạnh', 'Side panel')}>
          {panes.map(p => (
            <button key={p} aria-pressed={p === pane} onClick={() => setPick(p)}>
              {say(PANES[p])}
            </button>
          ))}
        </div>
        {(pane === 'fill' || pane === 'run') && (
          <>
            <select
              aria-label={L('Bộ giá trị', 'Set of values')}
              value={work.at}
              onChange={e => update(w => ({ ...w, at: Number(e.target.value) }))}
            >
              {work.cases.map((c, i) => (
                <option key={i} value={i}>
                  {c.name || `${L('Bộ', 'Set')} ${i + 1}`}
                </option>
              ))}
            </select>
            {pane === 'fill' && (
              <>
                <button
                  onClick={() =>
                    update(w => ({
                      ...w,
                      cases: [
                        ...w.cases,
                        { name: '', values: { ...w.cases[w.at].values }, expect: w.cases[w.at].expect },
                      ],
                      at: w.cases.length,
                    }))
                  }
                >
                  {L('Thêm bộ', 'Add a set')}
                </button>
                {work.cases.length > 1 && (
                  <button
                    onClick={() =>
                      update(w => ({ ...w, cases: w.cases.filter((_, i) => i !== w.at), at: Math.max(0, w.at - 1) }))
                    }
                  >
                    {L('Xóa bộ này', 'Delete this set')}
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      {pane === 'preview' && <InstructionPreview documentId={documentId} path={path} text={value} />}
      {/* A custom instruction, and a system prompt sent through an API, is the system part of a request. */}
      {pane === 'preview' && kind === 'ci' && (
        <div className="foot row">
          <ApiRequestCopy text={value} role="system" />
        </div>
      )}
      {pane === 'outline' && <Outline value={value} goLine={goLine} />}
      {pane === 'fill' && (
        <>
          <div className="scroll pad">
            {!names.length && (
              <p>
                {L(
                  'Prompt này chưa có biến. Viết {{tên biến}} ở chỗ cần thay đổi mỗi lần dùng, ô điền sẽ hiện ở đây.',
                  'This prompt has no blanks yet. Write {{name}} where the text changes each time; a box for it appears here.',
                )}
              </p>
            )}
            {work.cases.length > 1 && (
              <label>
                {L('Tên bộ', 'Name of the set')}
                <input value={current.name} maxLength={60} onChange={e => edit({ name: e.target.value })} />
              </label>
            )}
            {names.map(name => (
              <label key={name}>
                {name}
                <textarea
                  className="short one"
                  aria-label={name}
                  value={current.values[name] || ''}
                  onChange={e => edit({ values: { ...current.values, [name]: e.target.value } })}
                />
              </label>
            ))}
            <h2>{L('Prompt đã điền', 'The filled prompt')}</h2>
            <pre data-testid="filled-prompt">
              {filled.split(/(\{\{[^{}\r\n]+\}\})/).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}
            </pre>
          </div>
          <div className="foot row">
            <small>
              {n(filled.length)} {L('ký tự', 'characters')}
              {!!left.length && ` · ${L('còn trống', 'still empty')}: ${left.join(', ')}`}
            </small>
            {note && <span role="status">{say(note)}</span>}
            <button
              className="go"
              disabled={!filled.trim()}
              onClick={() =>
                void copyText(filled).then(
                  () => setNote(['Đã sao chép.', 'Copied.']),
                  e => setNote(toMessage(e)),
                )
              }
            >
              {L('Sao chép prompt đã điền', 'Copy the filled prompt')}
            </button>
            <ApiRequestCopy text={filled} role="user" />
          </div>
        </>
      )}
      {pane === 'run' && (
        <div className="scroll pad">
          <p>
            <small>
              {usable
                ? L(
                    'Chạy bản nháp đang mở với bộ giá trị ở trên. Nội dung được gửi tới provider bạn chọn.',
                    'Runs the open draft with the set of values above. The text is sent to the provider you choose.',
                  )
                : L(
                    'Chưa kết nối AI nào. Bạn vẫn có thể chạy prompt ở nơi khác rồi dán hai câu trả lời vào đây để so.',
                    'No AI is connected. You can still run the prompt elsewhere and paste both answers here to compare.',
                  )}
            </small>
          </p>
          {usable && (
            <div className="row">
              <label>
                Provider
                <select
                  aria-label={L('Provider chạy thử', 'Trial provider')}
                  value={provider}
                  onChange={e => {
                    setProvider(e.target.value);
                    setModel(providers.providers[e.target.value]?.defaultModel || '');
                  }}
                >
                  {Object.entries(providers.providers)
                    .filter(([, p]) => isUsable(p))
                    .map(([id, p]) => (
                      <option key={id} value={id}>
                        {p.name || id}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Model
                <input
                  aria-label={L('Model chạy thử', 'Trial model')}
                  value={model}
                  onChange={e => setModel(e.target.value)}
                />
              </label>
            </div>
          )}
          {!!left.length && (
            <p className="note">
              {L('Còn biến chưa điền', 'Blanks still empty')}: {left.join(', ')}
            </p>
          )}
          {error && (
            <p role="alert" className="note bad">
              {say(error)}
            </p>
          )}
          <div className="pairs">
            {(['A', 'B'] as const).map(side => (
              <div key={side} className="answer">
                <div className="row">
                  <strong>
                    {L('Câu trả lời', 'Answer')} {side}
                  </strong>
                  {usable && (
                    <button
                      className={
                        (side === 'A' && !work.A.text) || (side === 'B' && !!work.A.text && !work.B.text) ? 'go' : ''
                      }
                      disabled={!!busy || !provider || !filled.trim()}
                      onClick={() => void run(side)}
                    >
                      {busy === side ? L('Đang chạy…', 'Running…') : `${L('Chạy vào', 'Run into')} ${side}`}
                    </button>
                  )}
                </div>
                {work[side].from && <small>{work[side].from}</small>}
                <textarea
                  aria-label={`${L('Câu trả lời', 'Answer')} ${side}`}
                  placeholder={L('Chạy, hoặc dán câu trả lời vào đây', 'Run it, or paste an answer here')}
                  value={work[side].text}
                  onChange={e => update(w => ({ ...w, [side]: { text: e.target.value, from: '' } }))}
                />
                {!!work[side].text.trim() &&
                  expected.map(wanted => (
                    <p key={wanted} data-testid={`expect-${side}`}>
                      {has(work[side].text, wanted) ? '✓' : '✕'} {wanted}
                      {!has(work[side].text, wanted) && ` · ${L('không thấy', 'not found')}`}
                    </p>
                  ))}
              </div>
            ))}
          </div>
          <label>
            {L('Câu trả lời cần có (mỗi dòng một ý)', 'The answer must contain (one per line)')}
            <textarea className="short" value={current.expect} onChange={e => edit({ expect: e.target.value })} />
          </label>
          <div className="row">
            <button disabled={!work.A.text.trim() || !work.B.text.trim()} onClick={() => void compareAnswers()}>
              {L('So hai câu trả lời', 'Compare the two answers')}
            </button>
          </div>
          {diff && (
            <PhysicalDiff
              diff={diff}
              heads={[<p key="a">{work.A.from || 'A'}</p>, <p key="b">{work.B.from || 'B'}</p>]}
            />
          )}
          {adv && (
            <p>
              <small>
                {L(
                  'Hai câu trả lời chỉ là hai mẫu. Chạy lại cùng một prompt cũng có thể ra khác.',
                  'Two answers are only two samples. The same prompt can answer differently when run again.',
                )}
              </small>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
