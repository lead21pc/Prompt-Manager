import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { WorkspaceScope, WorkspaceSessionProvider, useWorkspaceSession } from './sessions/WorkspaceSession';
import DocumentWorkspace from './components/DocumentWorkspace';
import Library from './components/Library';
import SettingsPanel from './components/SettingsPanel';
import { hasUpdate, UpdatePanel, useUpdates } from './components/Updates';
import { setSettings, useUi } from './settings';
import PluginFrame from './components/PluginFrame';
import { setPluginContext, usePlugins } from './plugin-host';
import { live, textOf } from './plugin-types';
import { useModuleRuntime } from './components/ModuleRuntime';
import { Slot } from './components/module-slots';
import SimpleShell from './components/SimpleShell';
import WorkbenchControls from './components/WorkbenchControls';
import './canvas-app.css';
import './workbench.css';

export default function App() { return <WorkspaceSessionProvider><AppView /></WorkspaceSessionProvider>; }
function AppView() {
  const { lang, L, plugin, workbench, simpleTab, advancedTab, simpleFiles } = useUi(), root = useWorkspaceSession(), { slots } = useModuleRuntime();
  const { opened, active, workspaces, dirty } = root;
  const tabs = usePlugins().plugins.filter(p => live(p, 'tab')), shown = tabs.find(p => p.manifest.id === plugin);
  const [update, setUpdate] = useUpdates(), visited = useRef(new Set([workbench])); visited.current.add(workbench);
  for (const mode of visited.current) if (!slots.hosts.has(`workbench:${mode}`)) slots.hosts.set(`workbench:${mode}`, document.createElement('div'));
  useEffect(() => setPluginContext({ lang }), [lang]);
  useEffect(() => { if (workbench === 'simple') setPluginContext({ file: opened && root.draft ? { path: opened.document.relativePath, kind: opened.document.kind || root.area, text: root.draft.content, saved: !dirty, write: root.changeContent } : undefined, comparison: root.comparisonModel.result || undefined }); }, [workbench, opened?.document.id, root.draft?.content, dirty, root.comparisonModel.result]);
  const extras = {
    lib: <Library />,
    set: <SettingsPanel updates={<UpdatePanel state={update} setState={setUpdate} />} />,
    plug: shown ? <div className="plugin-tab"><h2>{textOf(shown.manifest.contributes.tab!.title, lang)}</h2><PluginFrame key={shown.manifest.id} plugin={shown} point="tab" /></div> : <p className="pad">{L('Chọn một plugin đã bật trong khay.', 'Choose an enabled plugin in the tray.')}</p>,
  };
  const updateButton = hasUpdate(update) && <button id="update" onClick={() => setSettings({ tab: 'set' })}>{L('Có bản mới', 'A new version')}</button>;
  return <div id="pm" data-workbench={workbench} className={workbench === 'advanced' ? 'canvas-app' : 'simple-app'}>
    <Slot id={`workbench:${workbench}`} />
    {visited.current.has('simple') && createPortal(<WorkspaceScope value={{ ...root, tab: simpleTab, files: simpleFiles }}><SimpleShell update={updateButton}><DocumentWorkspace layout="simple" tab={simpleTab} extras={extras} /></SimpleShell></WorkspaceScope>, slots.hosts.get('workbench:simple')!, 'simple-workbench')}
    {visited.current.has('advanced') && createPortal(<>
      <header className="canvas-chrome"><div id="logo"><b>PM</b><strong>PromptManager</strong></div><span>{L('Xưởng tự do', 'Free canvas studio')}</span>
        <small title={workspaces.find(w => w.id === active)?.rootPath}>{workspaces.find(w => w.id === active)?.rootPath || L('Workspace cá nhân', 'Personal workspace')}</small><WorkbenchControls />{updateButton}
      </header>
      <main><WorkspaceScope value={{ ...root, tab: advancedTab, openDocument: root.openCanvasDocument }}><DocumentWorkspace tab={advancedTab} extras={extras} /></WorkspaceScope></main>
    </>, slots.hosts.get('workbench:advanced')!, 'advanced-workbench')}
  </div>;
}
