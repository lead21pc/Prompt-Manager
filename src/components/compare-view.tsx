import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { DIFFERENCE_KINDS } from '../differences';
import type { Difference, DifferenceKind, Meaning } from '../differences';
import type { Rewording } from '../compare-summary';
import { useUi } from '../settings';
import type { Pair } from '../settings';
import type { From } from '../sessions/compare-review-session';

export const KINDS: Record<DifferenceKind, Pair> = {
  changed: ['Đổi', 'Changed'],
  lost: ['Mất', 'Lost'],
  added: ['Thêm', 'Added'],
  moved: ['Dời chỗ', 'Moved'],
};
export const MEANINGS: Record<Meaning, Pair> = {
  same: ['Giữ nguyên', 'Same'],
  weaker: ['Yếu đi', 'Weaker'],
  stronger: ['Mạnh hơn', 'Stronger'],
  different: ['Đổi nghĩa', 'Different'],
  lost: ['Mất', 'Lost'],
  new: ['Mới', 'New'],
  unclear: ['Chưa rõ', 'Unclear'],
};
export const PAIRING_KEY = 'pm-pairing',
  TARGET = 'pm-length-target',
  LOG = 'pm-ai-log';
export function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileName = (path: string) =>
  path
    .split(/[\\/]/)
    .at(-1)
    ?.replace(/\.[^.]+$/, '') || 'text';

/** The ring of kinds. Each kind is also a labelled button with its number, so colour is never the only key. */
export function Distribution({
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

/** What the parts of the comparison dashboard share: the review state and the small pieces of text they build from it. */
export function useCompareView() {
  const { reviewModel } = useWorkspaceSession();
  const {
    L,
    n,
    setSection,
    setMaybeOnly,
    list,
    unseen,
    quiet,
    setView,
    setOnly,
    setFocus,
    byId,
    earlierOf,
    join,
    reject,
  } = reviewModel;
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
  return {
    ...reviewModel,
    quietNote,
    fromText,
    current,
    agents,
    partial,
    stale,
    goTo,
    why,
    choices,
    text,
    place,
    sectionName,
  };
}
