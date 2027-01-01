import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import DocumentWorkspace from '../src/components/DocumentWorkspace';
import DocumentEditor from '../src/components/DocumentEditor';
import ComparisonPanel from '../src/components/ComparisonPanel';
import OperationPanel from '../src/components/OperationPanel';
import { WorkspaceSessionProvider, useWorkspaceSession } from '../src/sessions/WorkspaceSession';
import { setSettings, startSettings, useUi } from '../src/settings';

declare global {
  interface Window {
    sessionHarness: ReturnType<typeof useWorkspaceSession>;
  }
}
function Mirror({ name }: { name: string }) {
  const session = useWorkspaceSession();
  return (
    <textarea
      style={{ height: 28 }}
      aria-label={name}
      value={session.draft?.content || ''}
      disabled={session.busy}
      onChange={e => session.changeContent(e.target.value)}
    />
  );
}
function Harness() {
  const session = useWorkspaceSession(),
    { tab } = useUi();
  const [views, setViews] = useState(true),
    [layout, setLayout] = useState(0),
    [operationVisible, setOperationVisible] = useState(true);
  const controllerFixture = new URLSearchParams(location.search).has('controller');
  useEffect(() => {
    window.sessionHarness = session;
  }, [session]);
  return (
    <div id="pm" className="canvas-app">
      <header className="canvas-chrome">
        <nav>
          <button onClick={() => setViews(v => !v)}>toggle views</button>
          <button onClick={() => setLayout(n => n + 1)}>remount layout</button>
          <button onClick={() => setSettings({ tab: 'edit' })}>editor</button>
          <button onClick={() => setSettings({ tab: 'diff' })}>compare</button>
          <button
            onClick={() => {
              setOperationVisible(true);
              if (controllerFixture) session.studioModel.open('audit');
              setSettings({ tab: 'audit' });
            }}
          >
            operation
          </button>
          <button onClick={() => setSettings({ lang: 'en' })}>language</button>
        </nav>
      </header>
      <main>
        {views && (
          <div
            key={layout}
            data-testid="views"
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
          >
            <Mirror name="shared buffer one" />
            <Mirror name="shared buffer two" />
            {controllerFixture ? (
              <div style={{ overflow: 'auto' }}>
                {tab === 'edit' ? (
                  <DocumentEditor />
                ) : tab === 'diff' ? (
                  <ComparisonPanel />
                ) : tab === 'audit' && operationVisible ? (
                  <div data-testid="audit-surface">
                    <button onClick={() => setOperationVisible(false)}>Đóng vùng Kiểm tra</button>
                    <OperationPanel />
                  </div>
                ) : null}
              </div>
            ) : (
              <DocumentWorkspace tab={tab} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
setSettings({ workbench: 'advanced' });
startSettings();
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WorkspaceSessionProvider>
      <Harness />
    </WorkspaceSessionProvider>
  </React.StrictMode>,
);
