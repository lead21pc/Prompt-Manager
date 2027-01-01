import React, { useEffect } from 'react';
import { WorkspaceSessionProvider, useWorkspaceSession } from './sessions/WorkspaceSession';
import DocumentWorkspace from './components/DocumentWorkspace';
import Library from './components/Library';
import SettingsPanel from './components/SettingsPanel';
import { hasUpdate, UpdatePanel, useUpdates } from './components/Updates';
import { setSettings, useUi } from './settings';
import PluginFrame from './components/PluginFrame';
import { setPluginContext, usePlugins } from './plugin-host';
import { live, textOf } from './plugin-types';
import './canvas-app.css';
import SimpleShell from './components/SimpleShell';

export default function App() { return <WorkspaceSessionProvider><AppView /></WorkspaceSessionProvider>; }
function AppView() {
  const { lang, tab, L, plugin, workbench } = useUi(), { opened, active, workspaces, dirty } = useWorkspaceSession();
  const tabs = usePlugins().plugins.filter(p => live(p, 'tab')), shown = tabs.find(p => p.manifest.id === plugin);
  const [update, setUpdate] = useUpdates();
  useEffect(() => setPluginContext({ lang }), [lang]);
  const extras = {
    lib: <Library />,
    set: <SettingsPanel updates={<UpdatePanel state={update} setState={setUpdate} />} />,
    plug: shown ? <div className="plugin-tab"><h2>{textOf(shown.manifest.contributes.tab!.title, lang)}</h2><PluginFrame key={shown.manifest.id} plugin={shown} point="tab" /></div> : <p className="pad">{L('Chọn một plugin đã bật trong khay.', 'Choose an enabled plugin in the tray.')}</p>,
  };
  const updateButton = hasUpdate(update) && <button id="update" onClick={() => setSettings({ tab: 'set' })}>{L('Có bản mới', 'A new version')}</button>;
  if (workbench === 'simple') return <div id="pm" data-workbench="simple"><SimpleShell update={updateButton}><DocumentWorkspace tab={tab} layout="simple" extras={extras} /></SimpleShell></div>;
  return <div id="pm" className="canvas-app">
    <header className="canvas-chrome"><div id="logo"><b>PM</b><strong>PromptManager</strong></div><span>{L('Xưởng tự do', 'Free canvas studio')}</span>
      <small title={workspaces.find(w => w.id === active)?.rootPath}>{opened?.document.relativePath || workspaces.find(w => w.id === active)?.rootPath || L('Workspace cá nhân', 'Personal workspace')}{dirty ? ` · ${L('chưa lưu', 'unsaved')}` : ''}</small>
      {hasUpdate(update) && <button id="update" onClick={() => setSettings({ tab: 'set' })}>{L('Có bản mới', 'A new version')}</button>}
    </header>
    <main><DocumentWorkspace tab={tab} extras={extras} /></main>
  </div>;
}
