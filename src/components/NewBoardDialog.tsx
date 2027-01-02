import { useEffect, useRef, useState } from 'react';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';

export default function NewBoardDialog({ onClose }: { onClose: () => void }) {
  const { L, say } = useUi(),
    session = useWorkspaceSession(),
    dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(''),
    [error, setError] = useState<Message>(''),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      className="new-board-dialog"
      ref={dialog}
      aria-labelledby="new-board-title"
      onClose={onClose}
      onCancel={e => {
        if (saving) e.preventDefault();
      }}
    >
      <form
        onSubmit={async e => {
          e.preventDefault();
          if (saving || !name.trim()) return;
          setSaving(true);
          setError('');
          try {
            await session.createBoard(name.trim(), !session.active ? session.studioModel.snapshot() : undefined);
            onClose();
          } catch (e) {
            setError(toMessage(e));
            setSaving(false);
          }
        }}
      >
        <h2 id="new-board-title">{L('Tạo board mới', 'Create new board')}</h2>
        <p>
          {L(
            'Board được lưu trong thư mục boards của hồ sơ ứng dụng. Bạn có thể tạo file ngay, không cần chọn thư mục có sẵn.',
            'The board is saved in your application profile’s boards folder. You can create files immediately without choosing an existing folder.',
          )}
        </p>
        {!session.active && session.studioModel.nodes.length > 0 && (
          <p>
            {L(
              'Canvas đang soạn sẽ được giữ và lưu vào board mới.',
              'Your current canvas will be kept and saved in the new board.',
            )}
          </p>
        )}
        <label>
          {L('Tên board', 'Board name')}
          <input
            autoFocus
            required
            maxLength={80}
            value={name}
            disabled={saving}
            onChange={e => setName(e.target.value)}
          />
        </label>
        {error && <p role="alert">{say(error)}</p>}
        <div className="row">
          <button type="button" disabled={saving} onClick={onClose}>
            {L('Hủy', 'Cancel')}
          </button>
          <button disabled={saving || !name.trim()}>
            {L(saving ? 'Đang tạo…' : 'Tạo và mở', saving ? 'Creating…' : 'Create and open')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
