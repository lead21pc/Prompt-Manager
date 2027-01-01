import { setSettings, useUi } from '../settings';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';

export default function WorkbenchControls({ onNewBoard }: { onNewBoard: () => void }) {
  const { L, workbench, lang, adv } = useUi();
  const { busy, initialized } = useWorkspaceSession();
  return (
    <div className="workbench-controls">
      <button disabled={busy || !initialized} onClick={onNewBoard}>
        {L('Tạo board mới', 'Create new board')}
      </button>
      <div role="group" aria-label={L('Giao diện làm việc', 'Workbench')}>
        <button aria-pressed={workbench === 'simple'} onClick={() => setSettings({ workbench: 'simple' })}>
          Simple
        </button>
        <button aria-pressed={workbench === 'advanced'} onClick={() => setSettings({ workbench: 'advanced' })}>
          Advanced
        </button>
      </div>
      <label>
        <input type="checkbox" checked={adv} onChange={e => setSettings({ adv: e.target.checked })} />
        {L('Hiện chi tiết', 'Show details')}
      </label>
      <div role="group" aria-label="Ngôn ngữ / Language">
        <button aria-label="Tiếng Việt" aria-pressed={lang === 'vi'} onClick={() => setSettings({ lang: 'vi' })}>
          VI
        </button>
        <button aria-label="English" aria-pressed={lang === 'en'} onClick={() => setSettings({ lang: 'en' })}>
          EN
        </button>
      </div>
    </div>
  );
}
