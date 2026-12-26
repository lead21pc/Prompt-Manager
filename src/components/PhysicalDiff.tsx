import React, { useEffect, useRef, useState } from 'react';
import { useUi } from '../settings';
import type { DiffRow, DocumentDiff } from '../workspace-types';

/** Coloured rows. sample: only the colours, without controls, for the Settings preview. */
export function PhysicalDiff({ diff, onFact, onUse, sample }: { diff: DocumentDiff; onFact?: (id: string) => void; onUse?: () => void; sample?: boolean }) {
  const { L, adv } = useUi();
  const [layout, setLayout] = useState<'split' | 'inline'>('split');
  const [change, setChange] = useState(0);
  const leftPane = useRef<HTMLDivElement>(null), rightPane = useRef<HTMLDivElement>(null), inlinePane = useRef<HTMLDivElement>(null);
  useEffect(() => { setChange(0); }, [diff]);
  function jump(index: number) {
    if (!diff.facts.length) return;
    const next = (index + diff.facts.length) % diff.facts.length, id = diff.facts[next].id;
    setChange(next); onFact?.(id);
    for (const pane of [leftPane.current, rightPane.current, inlinePane.current]) {
      const anchor = pane?.querySelector<HTMLElement>(`[data-change="${id}"]`);
      // offsetTop and scrollTop share one unit at every interface scale; getBoundingClientRect does not.
      if (pane && anchor) pane.scrollTo({ top: anchor.offsetTop - (pane.clientHeight - anchor.offsetHeight) / 2 });
    }
  }
  const current = (row: DiffRow) => !sample && !!row.factId && row.factId === diff.facts[change]?.id || undefined;
  function line(row: DiffRow, side: 'old' | 'new', props: React.HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, unknown> = {}) {
    const text = side === 'old' ? row.oldText : row.newText, changed = row.type !== 'unchanged';
    return <div {...props} className={`cell ${text === undefined ? 'gap' : changed ? side === 'old' ? 'del' : 'add' : ''}`}>
      <span>{(side === 'old' ? row.oldLine : row.newLine) ?? ' '}</span>
      <span>{changed && text !== undefined ? side === 'old' ? '−' : '+' : ' '}</span>
      <span>{row.words && text !== undefined ? row.words.filter(p => side === 'old' ? !p.added : !p.removed).map((p, i) => p.added || p.removed ? <mark key={i}>{p.value}</mark> : p.value) : text}</span>
    </div>;
  }
  return <section aria-label={sample ? L('Xem thử màu so sánh', 'Diff colour sample') : L('Các dòng thay đổi', 'Changed lines')}>
    {!sample && <div className="bar">
      <div className="seg"><button aria-pressed={layout === 'split'} onClick={() => setLayout('split')}>{L('Hai cột', 'Side by side')}</button>
        <button aria-pressed={layout === 'inline'} onClick={() => setLayout('inline')}>{L('Liền dòng', 'Inline')}</button></div>
      <button disabled={!diff.facts.length} onClick={() => jump(change - 1)}>{L('Thay đổi trước', 'Previous change')}</button>
      <button disabled={!diff.facts.length} onClick={() => jump(change + 1)}>{L('Thay đổi sau', 'Next change')}</button>
      <strong>{diff.facts.length ? change + 1 : 0}/{diff.facts.length} {L('vùng thay đổi', 'changes')}</strong>
      {adv && <select aria-label={L('Chọn vùng thay đổi', 'Choose a change')} value={diff.facts[change]?.id || ''} disabled={!diff.facts.length}
        onChange={e => jump(diff.facts.findIndex(f => f.id === e.target.value))}>
        {!diff.facts.length && <option value="">{L('Không có thay đổi', 'No changes')}</option>}
        {diff.facts.map((f, i) => <option key={f.id} value={f.id}>{i + 1}: {{ added: L('thêm', 'added'), removed: L('bỏ', 'removed'), modified: L('sửa', 'edited') }[f.type]} ({f.oldRange?.start ?? '—'} → {f.newRange?.start ?? '—'})</option>)}
      </select>}
      {onUse && <button disabled={!diff.facts.length} onClick={() => { onFact?.(diff.facts[change].id); onUse(); }}>{L('Dùng vùng thay đổi cho LLM', 'Check this change with a model')}</button>}
    </div>}
    <div data-testid={sample ? undefined : 'physical-diff'} data-layout={layout} className="diff">
      {layout === 'split' ? <div className="panes">
        {(['old', 'new'] as const).map((side, i) => <React.Fragment key={side}>
          {i === 1 && <div role="separator" aria-orientation="vertical" aria-label={L('Vạch chia hai bản', 'Divider between the two versions')} />}
          <div ref={side === 'old' ? leftPane : rightPane} data-testid={sample ? undefined : `diff-${side}-pane`} role="group" aria-label={side === 'old' ? L('Bản bên trái', 'Left version') : L('Bản bên phải', 'Right version')} tabIndex={0} className="pane">
            {diff.rows.map((row, j) => <React.Fragment key={j}>{line(row, side, { 'data-change': row.factId, 'data-row': j, 'data-line': side === 'old' ? row.oldLine : row.newLine, 'data-current': current(row) })}</React.Fragment>)}
          </div>
        </React.Fragment>)}
      </div> : <div ref={inlinePane} tabIndex={0} role="group" aria-label={L('Hai bản liền dòng', 'Both versions inline')} className="pane">
        {diff.rows.map((row, i) => <div key={i} data-change={row.factId} data-current={current(row)}>
          {row.type === 'unchanged' ? line(row, 'new') : <>{row.oldText !== undefined && line(row, 'old')}{row.newText !== undefined && line(row, 'new')}</>}
        </div>)}</div>}
    </div>
    {!sample && <p className="foot">{L('CRLF và LF được coi là như nhau khi so sánh. Dòng trống cuối cùng là dấu xuống dòng ở cuối file.', 'CRLF and LF count as the same here. An empty last line is the line break at the end of the file.')}</p>}
    {!sample && adv && (diff.oldStructure || diff.newStructure) && <details><summary>{L('Cấu trúc và phạm vi nguồn', 'Structure and line ranges')}</summary>
      <div className="two">{[diff.oldStructure, diff.newStructure].map((structure, side) => <div key={side}>
        <strong>{side === 0 ? L('Bản cũ', 'Old version') : L('Bản mới', 'New version')}</strong>
        {structure?.error && <p className="note">{structure.error}</p>}
        {structure?.entries.filter(e => e.title).map((e, i) => <p key={i} className="tech">{e.title} · {e.line}–{e.endLine}</p>)}
      </div>)}</div>
    </details>}
  </section>;
}
