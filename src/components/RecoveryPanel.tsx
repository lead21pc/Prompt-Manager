import React, { useEffect, useState } from 'react';
import { PhysicalDiff } from './PhysicalDiff';
import { api } from '../api';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { DocumentComparison, RecoveryCopy } from '../workspace-types';

/** Older states of the unsaved text. Bringing one back replaces the draft only; the text it replaces becomes a copy itself. */
export default function RecoveryPanel({
  documentId,
  text,
  restore,
  disabled,
}: {
  documentId: string;
  text: string;
  restore: (copy: RecoveryCopy) => Promise<void>;
  disabled?: boolean;
}) {
  const { L, say, when, n } = useUi();
  const [copies, setCopies] = useState<RecoveryCopy[] | null>(null),
    [chosen, setChosen] = useState('');
  const [diff, setDiff] = useState<DocumentComparison | null>(null),
    [error, setError] = useState<Message>('');
  useEffect(() => {
    let live = true;
    api<RecoveryCopy[]>(`/documents/${documentId}/recovery`).then(
      list => {
        if (live) {
          setCopies(list);
          setChosen(list[0]?.id || '');
        }
      },
      e => {
        if (live) setError(toMessage(e));
      },
    );
    return () => {
      live = false;
    };
  }, [documentId]);
  const copy = copies?.find(c => c.id === chosen);
  useEffect(() => {
    let live = true;
    setDiff(null);
    if (copy?.content.trim() && text.trim())
      api<DocumentComparison>('/diff', {
        left: { kind: 'text', text },
        right: { kind: 'text', text: copy.content },
      }).then(
        d => {
          if (live) setDiff(d);
        },
        e => {
          if (live) setError(toMessage(e));
        },
      );
    return () => {
      live = false;
    };
  }, [copy]);
  return (
    <section className="box" aria-label={L('Bản khôi phục', 'Recovery copies')}>
      <div className="bar">
        <strong>{L('Bản khôi phục', 'Recovery copies')}</strong>
        {!!copies?.length && (
          <select
            aria-label={L('Chọn bản khôi phục', 'Choose a recovery copy')}
            value={chosen}
            onChange={e => setChosen(e.target.value)}
          >
            {copies.map(c => (
              <option key={c.id} value={c.id}>
                {when(c.createdAt)} · {n(c.content.length)} {L('ký tự', 'characters')}
              </option>
            ))}
          </select>
        )}
        <button
          className="go"
          disabled={disabled || !copy || copy.content === text}
          onClick={() => void restore(copy!)}
        >
          {L('Đưa vào bản nháp', 'Bring into the draft')}
        </button>
        <small>
          {L(
            'Giữ mỗi 5 phút khi bạn đang viết, trong 7 ngày. File trên đĩa không đổi.',
            'Kept every 5 minutes while you write, for 7 days. The file on disk does not change.',
          )}
        </small>
      </div>
      {error && (
        <p role="alert" className="note bad">
          {say(error)}
        </p>
      )}
      {copies && !copies.length && (
        <p className="pad">
          {L(
            'Chưa có bản nào. Bản đầu tiên được giữ khi bạn bắt đầu sửa file này.',
            'None yet. The first is kept when you start editing this file.',
          )}
        </p>
      )}
      {diff && (
        <PhysicalDiff
          diff={diff}
          heads={[
            <p key="a">{L('Bản nháp đang có', 'The draft you have')}</p>,
            <p key="b">{L('Bản khôi phục', 'Recovery copy')}</p>,
          ]}
        />
      )}
    </section>
  );
}
