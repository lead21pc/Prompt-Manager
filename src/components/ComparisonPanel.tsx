import React, { useRef, useState } from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import CompareDashboard from './CompareDashboard';
import { FILE_DRAG } from './FileTree';
import { PhysicalDiff } from './PhysicalDiff';
import { DEFAULTS, setSettings, useUi } from '../settings';
import { keep } from '../storage';

import { SIDES, put } from '../sessions/comparison-selection';
import type { SideName } from '../sessions/comparison-selection';
import { PICKER, pairKey } from '../sessions/comparison-session';
import type { RecentPair } from '../sessions/comparison-session';
export { emptyComparison, tick } from '../sessions/comparison-selection';
export type { ComparisonSelection } from '../sessions/comparison-selection';

function Splitter() {
  const { L } = useUi(),
    { split, setModuleSplit } = useWorkspaceSession(),
    bar = useRef<HTMLDivElement>(null),
    drag = useRef<{ y: number; height: number; zoom: number } | null>(null);
  const top = () => bar.current!.closest('.pair')!.querySelector('.sides') as HTMLElement;
  function size(height: number, save: boolean) {
    const pair = bar.current!.closest('.pair') as HTMLElement,
      next = Math.round(Math.max(150, Math.min(pair.clientHeight - 260, height)));
    pair.style.setProperty('--top', `${next}px`);
    if (save) {
      if (setModuleSplit) setModuleSplit(next);
      else setSettings({ split: next });
    }
  }
  const at = (e: React.PointerEvent) => drag.current!.height + (e.clientY - drag.current!.y) / drag.current!.zoom;
  return (
    <div
      ref={bar}
      className="splitter"
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-valuemin={150}
      aria-valuenow={split || undefined}
      title={L('Kéo để đổi chiều cao, bấm đúp để về mặc định', 'Drag to change the height, double-click to reset')}
      aria-label={L('Chiều cao khung chọn file', 'Height of the file picker')}
      onFocus={e => {
        e.currentTarget.setAttribute('aria-valuenow', String(top().offsetHeight));
        e.currentTarget.setAttribute(
          'aria-valuemax',
          String(Math.max(150, (e.currentTarget.closest('.pair') as HTMLElement).clientHeight - 260)),
        );
      }}
      onPointerDown={e => {
        const box = top();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          y: e.clientY,
          height: box.offsetHeight,
          zoom: box.getBoundingClientRect().height / box.offsetHeight,
        };
      }}
      onPointerMove={e => {
        if (drag.current) size(at(e), false);
      }}
      onPointerUp={e => {
        if (drag.current) {
          const height = at(e),
            moved = e.clientY !== drag.current.y;
          drag.current = null;
          if (moved) size(height, true);
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onDoubleClick={() => setSettings({ split: DEFAULTS.split })}
      onKeyDown={e => {
        const step = { ArrowUp: -24, ArrowDown: 24 }[e.key];
        if (step) {
          e.preventDefault();
          size(top().offsetHeight + step, true);
        }
      }}
    />
  );
}

const LABEL = { left: 'A', right: 'B' } as const;
export default function ComparisonPanel() {
  const {
    setOperationDiff: onFact,
    comparisonModel: model,
    comparison: selection,
    setComparison: setSelection,
    everything: documents,
    folder,
    openLog,
    sendToAudit,
  } = useWorkspaceSession();
  const {
    L,
    say,
    when,
    n,
    adv,
    recorded,
    histories,
    result,
    error,
    stale,
    comparing,
    picking,
    setPicking,
    pairs,
    generation,
    file,
    changeSide,
    compare,
    openPair,
    ready,
    pasted,
    source,
    owner,
    record,
  } = model;
  const [over, setOver] = useState<SideName | ''>('');
  const apart = (a: string, b: string) => a !== b,
    pairName = (p: RecentPair) =>
      (['left', 'right'] as const)
        .map(
          side =>
            `${apart(p.left.workspaceId, p.right.workspaceId) ? `${folder(p[side].workspaceId)} › ` : ''}${p[side].path}`,
        )
        .join(' → ');
  const across = !!result && !pasted && apart(owner(result.left.documentId), owner(result.right.documentId));
  const heads =
    result &&
    ([result.left, result.right].map((s, i) => (
      <React.Fragment key={i}>
        <p title={s.relativePath || undefined}>
          {s.kind === 'text'
            ? L('Văn bản dán', 'Pasted text')
            : `${across ? `${folder(owner(s.documentId))} › ` : ''}${s.relativePath}`}
        </p>
        {adv && (
          <p className="tech" title={s.contentHash}>
            {s.kind === 'text' ? '' : `${s.kind === 'current' ? 'CURRENT' : `revision ${s.revisionId}`} · ${s.type} · `}{' '}
            SHA-256 {s.contentHash}
          </p>
        )}
      </React.Fragment>
    )) as [React.ReactNode, React.ReactNode] | null);
  const diff = result && {
    left: source(result.left),
    right: source(result.right),
    leftHash: result.left.contentHash,
    rightHash: result.right.contentHash,
  };
  const actions = result && (
    <>
      {!pasted &&
        (recorded ? (
          <>
            <span role="status">
              {L('Đã ghi thay đổi.', 'Change recorded.')}
              {across && ` ${L('Nằm ở thư mục', 'It is in folder')} ${folder(recorded)}.`}
            </span>
            <button onClick={() => openLog(recorded)}>{L('Mở Nhật ký', 'Open Changelog')}</button>
          </>
        ) : (
          <button disabled={comparing || !result.facts.length} onClick={() => record(result)}>
            {L('Ghi Change', 'Record change')}
          </button>
        ))}
    </>
  );
  const swap = () => {
    generation.current++;
    const again = !!result;
    setSelection(previous => ({
      ...previous,
      left: previous.right,
      right: previous.left,
      run: previous.run + (again ? 1 : 0),
    }));
  };
  const strip = result && (
    <div
      className="box strip"
      data-folded={!picking || undefined}
      aria-label={L('Cặp đang so', 'The pair being compared')}
      role="group"
    >
      {[result.left, result.right].map((s, i) => (
        <React.Fragment key={i}>
          {i === 1 && (
            <button onClick={swap} title={L('Đổi A/B', 'Swap A/B')}>
              ⇄ {L('Đổi', 'Swap')}
            </button>
          )}
          <div>
            <b>{i ? 'B' : 'A'}</b>
            <span>
              <strong title={s.relativePath || undefined}>
                {s.kind === 'text' ? L('Văn bản dán', 'Pasted text') : s.relativePath.split(/[\\/]/).at(-1)}
              </strong>
              <small>
                {s.kind === 'text'
                  ? ''
                  : `${folder(owner(s.documentId))}${s.kind === 'revision' ? ` · ${L('bản lưu', 'revision')} ${s.revisionId!.slice(0, 8)}` : ''}`}
              </small>
            </span>
          </div>
        </React.Fragment>
      ))}
      <button
        aria-expanded={picking}
        onClick={() => {
          setPicking(!picking);
          keep(PICKER, picking ? 'folded' : 'open');
        }}
      >
        {picking ? L('Thu gọn khung chọn', 'Fold the picker') : L('Chọn file khác', 'Pick other files')}
      </button>
    </div>
  );
  // The pair strip, the file list, the two sides, the splitter and the result are cells of one grid (.work.pair).
  return (
    <section aria-label={L('So sánh tài liệu', 'Compare documents')}>
      {strip}
      <div className="sides">
        {SIDES.map(side => {
          const value = selection[side],
            label = LABEL[side],
            doc = file(side);
          return (
            <div
              key={side}
              className="box side"
              data-side={label}
              data-over={over === side || undefined}
              onDragOver={e => {
                if (e.dataTransfer.types.includes(FILE_DRAG)) {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  setOver(side);
                }
              }}
              onDragLeave={e => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver('');
              }}
              onDrop={e => {
                const id = e.dataTransfer.getData(FILE_DRAG);
                if (id) {
                  e.preventDefault();
                  e.stopPropagation();
                  setOver('');
                  setSelection(previous => put(previous, side, id));
                }
              }}
            >
              <div className="name">
                <b>{label}</b>
                <select
                  aria-label={`${L('Tài liệu', 'Document')} ${label}`}
                  value={value.documentId}
                  onChange={e => changeSide(side, { ...value, documentId: e.target.value, revisionId: '' })}
                >
                  <option value="">{L('Văn bản dán', 'Pasted text')}</option>
                  {documents
                    .filter(d => selection.candidates.includes(d.id))
                    .map(d => (
                      <option key={d.id} value={d.id}>
                        {d.relativePath} · {folder(d.workspaceId)}
                        {d.missing ? L(' (đã mất file)', ' (file missing)') : ''}
                      </option>
                    ))}
                </select>
              </div>
              {value.documentId ? (
                <div className="picked">
                  <strong>{doc?.relativePath}</strong>
                  <span>
                    {L('Thư mục', 'Folder')}: {doc && folder(doc.workspaceId)}
                  </span>
                  {adv || value.revisionId ? (
                    <select
                      aria-label={`${L('Nguồn', 'Source')} ${label}`}
                      value={value.revisionId}
                      onChange={e => changeSide(side, { ...value, revisionId: e.target.value })}
                    >
                      <option value="">{L('CURRENT · file trên đĩa', 'CURRENT · file on disk')}</option>
                      {(histories[value.documentId] || []).map((r, i) => (
                        <option key={r.id} value={r.id}>
                          {i + 1} · {when(r.observedAt)} · {r.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span>{L('Bản đang lưu trên đĩa', 'The version saved on disk')}</span>
                  )}
                </div>
              ) : (
                <textarea
                  aria-label={`${L('Văn bản dán', 'Pasted text')} ${label}`}
                  spellCheck={false}
                  value={value.text}
                  onChange={e => changeSide(side, { ...value, text: e.target.value })}
                  placeholder={L(
                    'Kéo file vào đây, tích ô bên trái, hoặc dán prompt từ bất cứ đâu.',
                    'Drag a file here, tick one on the left, or paste a prompt from anywhere.',
                  )}
                />
              )}
            </div>
          );
        })}
        <div className="row">
          <button className="go" disabled={comparing || !ready} onClick={() => void compare()}>
            {comparing ? L('Đang so sánh…', 'Comparing…') : L('So sánh A/B', 'Compare A/B')}
          </button>
          <button disabled={!ready} onClick={swap}>
            {L('Đổi A/B', 'Swap A/B')}
          </button>
          {!!pairs.length && (
            <select
              aria-label={L('Cặp gần đây', 'Recent pairs')}
              value=""
              onChange={e => {
                const pair = pairs.find(p => pairKey(p) === e.target.value);
                if (pair) void openPair(pair);
              }}
            >
              <option value="">
                {L('Cặp gần đây', 'Recent pairs')} ({n(pairs.length)})
              </option>
              {pairs.map(p => (
                <option key={pairKey(p)} value={pairKey(p)}>
                  {pairName(p)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <Splitter />
      <div className="box result">
        {stale && (
          <p role="status" className="note">
            {L(
              'Nguồn CURRENT đã thay đổi hoặc mất file. Hãy so sánh lại để nạp dữ liệu mới.',
              'The CURRENT source changed or its file is gone. Compare again to load the new data.',
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="note bad">
            {say(error)}
          </p>
        )}
        {!result || !diff || !heads ? (
          <div className="pad">
            <p>
              {ready
                ? L('Bấm So sánh A/B để xem thay đổi ở đây.', 'Press Compare A/B to see the changes here.')
                : L(
                    'Chọn đủ hai bản để so sánh. Hai file có thể nằm ở hai thư mục khác nhau.',
                    'Pick two versions to compare. The two files may come from different folders.',
                  )}{' '}
              <small>
                {L(
                  `Đã chọn ${n(selection.candidates.length)} file.`,
                  `${n(selection.candidates.length)} ${selection.candidates.length === 1 ? 'file' : 'files'} selected.`,
                )}{' '}
                {L(
                  'File được đọc từ đĩa, không dùng bản nháp chưa lưu.',
                  'Files are read from disk, not from your unsaved draft.',
                )}
              </small>
            </p>
            {!!pairs.length && !comparing && (
              <div className="recent">
                <strong>{L('Cặp gần đây', 'Recent pairs')}</strong>
                {pairs.slice(0, 5).map(p => (
                  <button key={pairKey(p)} onClick={() => void openPair(p)}>
                    {pairName(p)}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <CompareDashboard
            key={`${result.left.contentHash} ${result.right.contentHash}`}
            result={result}
            heads={heads}
            record={actions}
            whole={
              <PhysicalDiff
                diff={result}
                onUse={adv ? () => (sendToAudit ? sendToAudit() : setSettings({ tab: 'audit' })) : undefined}
                onFact={id => onFact({ ...diff, factIds: [id] })}
                heads={heads}
                actions={<></>}
              />
            }
          />
        )}
      </div>
    </section>
  );
}
