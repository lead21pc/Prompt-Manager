import React, { useEffect, useRef } from 'react';
import { WorkspaceSessionProvider } from './sessions/WorkspaceSession';
import DocumentWorkspace from './components/DocumentWorkspace';
import Library from './components/Library';
import SettingsPanel from './components/SettingsPanel';
import { hasUpdate, UpdatePanel, useUpdates } from './components/Updates';
import { AREAS, TABS, setSettings, useUi } from './settings';
import PluginFrame from './components/PluginFrame';
import { setPluginContext, usePlugins } from './plugin-host';
import { live, textOf } from './plugin-types';
import type { Pair, Tab } from './settings';

const NAMES: Record<Tab, Pair> = { home: ['Trang đầu', 'Home'], edit: ['Soạn', 'Write'], diff: ['So sánh', 'Compare'], audit: ['Kiểm tra', 'Audit'], log: ['Nhật ký', 'Changelog'],
  ver: ['Phiên bản', 'Versions'], lib: ['Thư viện', 'Library'], set: ['Cài đặt', 'Settings'], plug: ['Plugin', 'Plugin'] };
const LEDES: Record<Tab, Pair> = {
  home: ['Chọn khu bạn muốn làm. Các công cụ bên trái dùng chung cho cả ba khu', 'Choose what you are working on. The tools on the left are the same for all three'],
  edit: ['Bố trí nguồn, phân giải A/B và tách vùng đọc/sửa trên canvas', 'Arrange sources, compare A/B and detach reading surfaces on the canvas'],
  diff: ['Xem chính xác câu chữ nào đã đổi giữa hai bản', 'See exactly which words changed between two versions'],
  audit: ['Tìm chỗ mâu thuẫn, mơ hồ hoặc mất bảo đảm trong câu chữ', 'Find conflicts, vague wording and lost guarantees in the text'],
  log: ['Ghi lại điều gì đã đổi, dựa trên hai bản có thật', 'Record what changed, backed by two real versions'],
  ver: ['Bản nào đang dùng, sinh ra từ bản nào, core đã lệch chưa', 'Which version is in use, where it came from, and whether its core has moved on'],
  lib: ['Changelog, rationale, audit là gì và viết thế nào', 'What changelogs, rationales and audits are, and how to write them'],
  set: ['Đổi là thấy ngay, được nhớ trên máy này', 'Applied at once and remembered on this computer'],
  plug: ['Chạy trong khung cách ly, chỉ với những quyền bạn đã cho', 'Runs in an isolated frame, with only the permissions you gave'],
};
const ICONS: Record<Tab, React.ReactNode> = {
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />, diff: <path d="M12 3v18M4 8h5M4 12h5M15 12h5M15 16h5" />,
  audit: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l5 5M8.5 11l2 2 3.5-4" /></>, log: <path d="M6 3h12v18H6zM9.5 8h5M9.5 12h5M9.5 16h3" />,
  ver: <><circle cx="6" cy="5" r="2.3" /><circle cx="6" cy="19" r="2.3" /><circle cx="18" cy="11" r="2.3" /><path d="M6 7.5v9M6 14c0-3 4-3 9.5-3" /></>,
  lib: <path d="M12 6c-2-1.5-5-2-8-2v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14" />,
  set: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  plug: <path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" />,
};

export default function App() { return <WorkspaceSessionProvider><AppView /></WorkspaceSessionProvider>; }

function AppView() {
  const { lang, tab, area, adv, hide, L, say, plugin } = useUi();
  const tabs = usePlugins().plugins.filter(p => live(p, 'tab')), shown = tab === 'plug' ? tabs.find(p => p.manifest.id === plugin) : undefined;
  useEffect(() => setPluginContext({ lang }), [lang]);
  const main = useRef<HTMLElement>(null), [update, setUpdate] = useUpdates();
  useEffect(() => { main.current?.scrollTo(0, 0); }, [tab]);
  return (
    /* Session ownership stays above the shell and its views, independently of their layout. */
    <div id="pm">
      <aside id="rail">
        <div id="logo">Prompt<br /><b>Manager</b></div>
        <nav aria-label={L('Phần việc', 'Sections')}>
          {TABS.filter(t => !hide.includes(t)).map(t => <React.Fragment key={t}><button data-tab={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setSettings({ tab: t })}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[t]}</svg>{say(NAMES[t])}</button>
            {t === 'home' && <p id="area">{say(AREAS[area].name)}</p>}</React.Fragment>)}
          {tabs.map(p => <button key={p.manifest.id} data-tab="plug" data-plugin={p.manifest.id} aria-current={tab === 'plug' && plugin === p.manifest.id ? 'page' : undefined} onClick={() => setSettings({ tab: 'plug', plugin: p.manifest.id })}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS.plug}</svg>{textOf(p.manifest.contributes.tab!.title, lang)}</button>)}
        </nav>
        {hasUpdate(update) && <button id="update" onClick={() => setSettings({ tab: 'set' })}>{L('Có bản mới', 'A new version')}</button>}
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
      <main ref={main} tabIndex={-1} className={tab === 'diff' || tab === 'edit' || tab === 'plug' ? 'fill' : ''}>
        <header><h1>{shown ? textOf(shown.manifest.contributes.tab!.title, lang) : say(NAMES[tab])}</h1><p>{say(LEDES[tab])}</p></header>
        <DocumentWorkspace tab={tab} />
        {tab === 'lib' && <Library />}
        {tab === 'plug' && (shown ? <div className="plugin-tab"><PluginFrame key={shown.manifest.id} plugin={shown} point="tab" /></div>
          : <p className="box pad">{L('Plugin này đang tắt hoặc đã gỡ. Bật lại trong Cài đặt › Plugin.', 'This plugin is off or was removed. Turn it on again in Settings › Plugin.')}</p>)}
        <div hidden={tab !== 'set'}><SettingsPanel updates={<UpdatePanel state={update} setState={setUpdate} />} /></div>
      </main>
    </div>
  );
}
