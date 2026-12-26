import React, { useEffect, useRef, useState } from 'react';
import DocumentWorkspace from './components/DocumentWorkspace';
import Library from './components/Library';
import SettingsPanel from './components/SettingsPanel';
import LegacyApp from './LegacyApp';
import { TABS, setSettings, useUi } from './settings';
import type { Pair, Tab } from './settings';

const NAMES: Record<Tab, Pair> = { edit: ['Soạn', 'Write'], diff: ['So sánh', 'Compare'], audit: ['Kiểm tra', 'Audit'], log: ['Nhật ký', 'Changelog'],
  ver: ['Phiên bản', 'Versions'], lib: ['Thư viện', 'Library'], set: ['Cài đặt', 'Settings'] };
const LEDES: Record<Tab, Pair> = {
  edit: ['Viết ở một bên, xem nền tảng nhận được gì ở bên kia', 'Write on one side, see what the platform receives on the other'],
  diff: ['Xem chính xác câu chữ nào đã đổi giữa hai bản', 'See exactly which words changed between two versions'],
  audit: ['Tìm chỗ mâu thuẫn, mơ hồ hoặc mất bảo đảm trong câu chữ', 'Find conflicts, vague wording and lost guarantees in the text'],
  log: ['Ghi lại điều gì đã đổi, dựa trên hai bản có thật', 'Record what changed, backed by two real versions'],
  ver: ['Mỗi lần lưu là một bản được giữ nguyên, có thể đọc lại', 'Every save is kept as it was, ready to read again'],
  lib: ['Changelog, rationale, audit là gì và viết thế nào', 'What changelogs, rationales and audits are, and how to write them'],
  set: ['Đổi là thấy ngay, được nhớ trên máy này', 'Applied at once and remembered on this computer'],
};
const ICONS: Record<Tab, React.ReactNode> = {
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />, diff: <path d="M12 3v18M4 8h5M4 12h5M15 12h5M15 16h5" />,
  audit: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5M8.5 11l2 2 3.5-4" /></>, log: <path d="M6 3h12v18H6zM9.5 8h5M9.5 12h5M9.5 16h3" />,
  ver: <><circle cx="6" cy="5" r="2.3" /><circle cx="6" cy="19" r="2.3" /><circle cx="18" cy="11" r="2.3" /><path d="M6 7.5v9M6 14c0-3 4-3 9.5-3" /></>,
  lib: <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14" />,
  set: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
};

export default function App() {
  const { lang, tab, adv, hide, L, say } = useUi();
  const [legacy, setLegacy] = useState(false);
  const main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [tab]);
  return <>
    {/* The workspace stays mounted behind every tab, language and the old library, so an open draft is never dropped. */}
    <div id="pm" hidden={legacy}>
      <aside id="rail">
        <div id="logo">Prompt<br /> <b>Manager</b></div>
        <nav aria-label={L('Phần việc', 'Sections')}>
          {TABS.filter(t => !hide.includes(t)).map(t => <button key={t} data-tab={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setSettings({ tab: t })}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[t]}</svg>{say(NAMES[t])}</button>)}
        </nav>
        <div id="switches">
          <div role="group" aria-label="Ngôn ngữ / Language">
            <button lang="vi" aria-label="Tiếng Việt" aria-pressed={lang === 'vi'} onClick={() => setSettings({ lang: 'vi' })}>VI</button>
            <button lang="en" aria-label="English" aria-pressed={lang === 'en'} onClick={() => setSettings({ lang: 'en' })}>EN</button>
          </div>
          <div role="group" aria-label={L('Chế độ', 'Mode')}>
            <button aria-pressed={!adv} onClick={() => setSettings({ adv: false })}>{L('Đơn giản', 'Simple')}</button>
            <button aria-pressed={adv} onClick={() => setSettings({ adv: true })}>{L('Nâng cao', 'Advanced')}</button>
          </div>
        </div>
      </aside>
      <main ref={main} tabIndex={-1} className={tab === 'diff' ? 'fill' : ''}>
        <header><h1>{say(NAMES[tab])}</h1><p>{say(LEDES[tab])}</p></header>
        <DocumentWorkspace tab={tab} />
        {tab === 'lib' && <Library />}
        <div hidden={tab !== 'set'}><SettingsPanel openLegacy={() => setLegacy(true)} /></div>
      </main>
    </div>
    {legacy && <div className="h-screen flex flex-col bg-gray-100 text-gray-800" style={{ colorScheme: 'light' }}>
      <div className="bg-gray-900 text-white px-4 py-2 flex gap-4 items-center"><strong>{L('Thư viện prompt cũ', 'Old prompt library')}</strong>
        <button className="underline" onClick={() => setLegacy(false)}>{L('Quay lại app', 'Back to the app')}</button></div>
      <div className="flex-1 min-h-0 overflow-auto"><LegacyApp /></div>
    </div>}
  </>;
}
