import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { copyText } from './clipboard';
import { ExpandButton, usePopout } from './popout';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { DiffRow, DocumentDiff } from '../workspace-types';

/** Coloured rows. sample: only the colours, without controls, for the Settings preview. heads: one title above each side, with copy and expand buttons. actions: buttons at the end of the bar. */
export function PhysicalDiff({
  diff,
  onFact,
  onUse,
  sample,
  heads,
  actions,
}: {
  diff: DocumentDiff;
  onFact?: (id: string) => void;
  onUse?: () => void;
  sample?: boolean;
  heads?: [React.ReactNode, React.ReactNode];
  actions?: React.ReactNode;
}) {
  const { L, say, adv } = useUi();
  const [layout, setLayout] = useState<'split' | 'inline'>('split');
  const [change, setChange] = useState(0);
  const leftPane = useRef<HTMLDivElement>(null),
    rightPane = useRef<HTMLDivElement>(null),
    inlinePane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setChange(0);
  }, [diff]);
  /** Which part is lifted out over the page. The first row in view stays in view, because a wider pane wraps differently. */
  const [zoom, setZoom] = useState<'' | 'both' | 'old' | 'new'>(''),
    top = useRef<number[]>([]),
    shell = usePopout<HTMLElement>(!!zoom, () => expand(''));
  const [note, setNote] = useState<Message>('');
  useEffect(() => {
    setNote('');
  }, [diff]);
  function expand(next: typeof zoom) {
    const panes = [leftPane.current, rightPane.current].map(pane =>
      !pane?.clientHeight
        ? -1
        : [...pane.children].findIndex(
            row => (row as HTMLElement).offsetTop + (row as HTMLElement).offsetHeight > pane.scrollTop + 2,
          ),
    );
    top.current = panes.map((row, i) => (row < 0 ? panes[1 - i] : row));
    if (next === 'old' || next === 'new') setLayout('split');
    setZoom(next);
  }
  useLayoutEffect(() => {
    [leftPane.current, rightPane.current].forEach((pane, i) => {
      const row = pane?.children[top.current[i]] as HTMLElement | undefined;
      if (pane && row) pane.scrollTop = row.offsetTop;
    });
  }, [zoom]);
  function copy(side: 'old' | 'new') {
    const name = side === 'old' ? 'A' : 'B',
      text = diff.rows
        .map(row => (side === 'old' ? row.oldText : row.newText))
        .filter(line => line !== undefined)
        .join('\n');
    void copyText(text).then(
      () => setNote([`Đã sao chép ${name}.`, `${name} copied.`]),
      e => setNote(toMessage(e)),
    );
  }
  const toggle = (part: 'both' | 'old' | 'new', name: string) => (
    <ExpandButton open={zoom === part} name={name} toggle={() => expand(zoom === part ? '' : part)} />
  );
  function jump(index: number) {
    if (!diff.facts.length) return;
    const next = (index + diff.facts.length) % diff.facts.length,
      id = diff.facts[next].id;
    setChange(next);
    onFact?.(id);
    for (const pane of [leftPane.current, rightPane.current, inlinePane.current]) {
      const anchor = pane?.querySelector<HTMLElement>(`[data-change="${id}"]`);
      // offsetTop and scrollTop share one unit at every interface scale; getBoundingClientRect does not.
      if (pane && anchor) pane.scrollTo({ top: anchor.offsetTop - (pane.clientHeight - anchor.offsetHeight) / 2 });
    }
  }
  const current = (row: DiffRow) => (!sample && !!row.factId && row.factId === diff.facts[change]?.id) || undefined;
  function line(
    row: DiffRow,
    side: 'old' | 'new',
    props: React.HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, unknown> = {},
  ) {
    const text = side === 'old' ? row.oldText : row.newText,
      changed = row.type !== 'unchanged';
    return (
      <div
        {...props}
        className={`cell ${text === undefined ? 'gap' : changed ? (side === 'old' ? 'del' : 'add') : ''}`}
      >
        <span>{(side === 'old' ? row.oldLine : row.newLine) ?? ' '}</span>
        <span>{changed && text !== undefined ? (side === 'old' ? '−' : '+') : ' '}</span>
        <span>
          {row.words && text !== undefined
            ? row.words
                .filter(p => (side === 'old' ? !p.added : !p.removed))
                .map((p, i) => (p.added || p.removed ? <mark key={i}>{p.value}</mark> : p.value))
            : text}
        </span>
      </div>
    );
  }
  return (
    <section
      ref={shell}
      className={zoom ? `only-${zoom}` : undefined}
      aria-label={sample ? L('Xem thử màu so sánh', 'Diff colour sample') : L('Các dòng thay đổi', 'Changed lines')}
    >
      {!sample && (
        <div className="bar">
          <div className="seg">
            <button aria-pressed={layout === 'split'} onClick={() => setLayout('split')}>
              {L('Hai cột', 'Side by side')}
            </button>
            <button
              aria-pressed={layout === 'inline'}
              onClick={() => {
                setLayout('inline');
                if (zoom === 'old' || zoom === 'new') setZoom('both');
              }}
            >
              {L('Liền dòng', 'Inline')}
            </button>
          </div>
          <div className="steps">
            {(
              [
                [-1, '↑', L('Thay đổi trước', 'Previous change')],
                [1, '↓', L('Thay đổi sau', 'Next change')],
              ] as const
            ).map(([step, arrow, name]) => (
              <button
                key={step}
                aria-label={name}
                title={name}
                disabled={!diff.facts.length}
                onClick={() => jump(change + step)}
              >
                {arrow}
              </button>
            ))}
          </div>
          <strong>
            {diff.facts.length
              ? `${change + 1}/${diff.facts.length} ${L('vùng thay đổi', 'changes')}`
              : L('Không có thay đổi', 'No changes')}
          </strong>
          {adv && (
            <select
              aria-label={L('Chọn vùng thay đổi', 'Choose a change')}
              value={diff.facts[change]?.id || ''}
              disabled={!diff.facts.length}
              onChange={e => jump(diff.facts.findIndex(f => f.id === e.target.value))}
            >
              {!diff.facts.length && <option value="">{L('Không có thay đổi', 'No changes')}</option>}
              {diff.facts.map((f, i) => (
                <option key={f.id} value={f.id}>
                  {i + 1}:{' '}
                  {{ added: L('thêm', 'added'), removed: L('bỏ', 'removed'), modified: L('sửa', 'edited') }[f.type]} (
                  {f.oldRange?.start ?? '—'} → {f.newRange?.start ?? '—'})
                </option>
              ))}
            </select>
          )}
          {onUse && (
            <button
              disabled={!diff.facts.length}
              onClick={() => {
                onFact?.(diff.facts[change].id);
                onUse();
              }}
            >
              {L('Dùng vùng thay đổi cho LLM', 'Check this change with a model')}
            </button>
          )}
          {actions && (
            <div className="end">
              {note && <span role="status">{say(note)}</span>}
              {actions}
              {toggle('both', L('cả hai khung', 'both sides'))}
            </div>
          )}
        </div>
      )}
      {heads && (
        <div className="heads" data-testid={adv ? 'comparison-provenance' : undefined}>
          {(['old', 'new'] as const).map((side, i) => {
            const name = i === 0 ? 'A' : 'B',
              label = `${L('Sao chép', 'Copy')} ${name}`;
            return (
              <div key={side} data-side={side} data-testid={`diff-${side}-head`}>
                <b>{name}</b>
                <div>{heads[i]}</div>
                <button className="icon" aria-label={label} title={label} onClick={() => copy(side)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 9h11v11H9zM15 9V4H4v11h5" />
                  </svg>
                </button>
                {toggle(side, name)}
              </div>
            );
          })}
        </div>
      )}
      <div data-testid={sample ? undefined : 'physical-diff'} data-layout={layout} className="diff">
        {layout === 'split' ? (
          <div className="panes">
            {(['old', 'new'] as const).map((side, i) => (
              <React.Fragment key={side}>
                {i === 1 && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={L('Vạch chia hai bản', 'Divider between the two versions')}
                  />
                )}
                <div
                  ref={side === 'old' ? leftPane : rightPane}
                  data-testid={sample ? undefined : `diff-${side}-pane`}
                  data-side={sample ? undefined : side}
                  role="group"
                  aria-label={side === 'old' ? L('Bản bên trái', 'Left version') : L('Bản bên phải', 'Right version')}
                  tabIndex={0}
                  className="pane"
                >
                  {diff.rows.map((row, j) => (
                    <React.Fragment key={j}>
                      {line(row, side, {
                        'data-change': row.factId,
                        'data-row': j,
                        'data-line': side === 'old' ? row.oldLine : row.newLine,
                        'data-current': current(row),
                      })}
                    </React.Fragment>
                  ))}
                </div>
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div
            ref={inlinePane}
            tabIndex={0}
            role="group"
            aria-label={L('Hai bản liền dòng', 'Both versions inline')}
            className="pane"
          >
            {diff.rows.map((row, i) => (
              <div key={i} data-change={row.factId} data-current={current(row)}>
                {row.type === 'unchanged' ? (
                  line(row, 'new')
                ) : (
                  <>
                    {row.oldText !== undefined && line(row, 'old')}
                    {row.newText !== undefined && line(row, 'new')}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {!sample && adv && (diff.oldStructure || diff.newStructure) && (
        <details>
          <summary>{L('Cấu trúc và phạm vi nguồn', 'Structure and line ranges')}</summary>
          <p>
            <small>
              {L(
                'CRLF và LF được coi là như nhau khi so sánh. Dòng trống cuối cùng là dấu xuống dòng ở cuối file.',
                'CRLF and LF count as the same here. An empty last line is the line break at the end of the file.',
              )}
            </small>
          </p>
          <div className="two">
            {[diff.oldStructure, diff.newStructure].map((structure, side) => (
              <div key={side}>
                <strong>{side === 0 ? L('Bản cũ', 'Old version') : L('Bản mới', 'New version')}</strong>
                {structure?.error && <p className="note">{structure.error}</p>}
                {structure?.entries
                  .filter(e => e.title)
                  .map((e, i) => (
                    <p key={i} className="tech">
                      {e.title} · {e.line}–{e.endLine}
                    </p>
                  ))}
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}
