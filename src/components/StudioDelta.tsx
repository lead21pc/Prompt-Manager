import React from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';

/** The server's physical facts define the groups; neither column is editable input. */
export default function StudioDelta() {
  const { comparisonModel: { result, error, stale, comparing }, L, say } = useWorkspaceSession();
  return <section className="studio-delta" aria-label={L('Nội dung thay đổi', 'Changed content')}>
    <div className="studio-delta-head"><strong>− {L('Phần bớt', 'Removed')}</strong><strong>+ {L('Phần thêm', 'Added')}</strong></div>
    <div className="studio-delta-scroll nowheel" tabIndex={0}>
      {error && <p role="alert" className="note bad">{say(error)}</p>}
      {stale && <p role="status" className="note">{L('Nguồn đã đổi. So sánh lại để đọc thay đổi mới.', 'Sources changed. Compare again to read the new changes.')}</p>}
      {!result ? <p className="pad">{comparing ? L('Đang phân giải A/B…', 'Comparing A/B…') : L('Chọn hai bản đầy đủ rồi bấm Phân giải A/B.', 'Choose two complete sources, then press Compare A/B.')}</p>
        : !result.facts.length ? <p className="pad">{L('Không có thay đổi.', 'No changes.')}</p>
        : result.facts.map((fact, index) => {
          const rows = result.rows.filter(row => row.factId === fact.id && row.type !== 'unchanged');
          return <div className="studio-delta-group" key={fact.id} data-testid="delta-group" data-fact={fact.id}>
            {(['old', 'new'] as const).map(side => {
              const range = side === 'old' ? fact.oldRange : fact.newRange;
              const text = rows.map(row => side === 'old' ? row.oldText : row.newText).filter(text => text !== undefined);
              return <div key={side} data-side={side}><small>{index + 1} · {side === 'old' ? 'A' : 'B'} · {range ? `${L('dòng', 'line')} ${range.start}${range.end !== range.start ? `–${range.end}` : ''}` : '—'}</small>
                <pre>{text.length ? text.join('\n') : '—'}</pre></div>;
            })}
          </div>;
        })}
    </div>
    <small className="studio-hint">{L('Căn hàng theo cụm thay đổi. Nguồn chạy thử vẫn là A/B đầy đủ.', 'Aligned by change group. Test inputs remain the complete A/B sources.')}</small>
  </section>;
}
