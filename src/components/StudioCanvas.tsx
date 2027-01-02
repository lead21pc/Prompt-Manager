import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Background, Controls, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import type { AriaLabelConfig, ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../studio.css';
import '../canvas-app.css';
import '../graph.css';
import { AREAS, setSettings, useUi } from '../settings';
import type { Tab } from '../settings';
import type { StudioNode, Surface } from '../sessions/studio-session';
import { MODULES, ports, emptySource, validConnection } from '../graph';
import type { ModuleKind } from '../graph';
import { usePlugins } from '../plugin-host';
import { live, textOf } from '../plugin-types';
import { FILE_DRAG } from './FileTree';
import { useModuleRuntime } from './ModuleRuntime';
import ChangelogPanel from './ChangelogPanel';
import { Slot } from './module-slots';
import { keep, stored } from '../storage';
import { CATALOG, NAMES, STUDIO_DRAG, TEMPLATES } from './canvas-catalog';
import type { Drawer } from './canvas-catalog';
import { QuickAdd } from './QuickAdd';
import { WorkspaceDrawerResizer } from './WorkspaceDrawerResizer';
import { useAddMenu } from './canvas-add-menu';
import { ModuleView, nodeTypes } from './ModuleView';

export default function StudioCanvas({
  children: _children,
  controls: _controls,
  files,
  surfaces,
}: {
  children: React.ReactNode;
  controls: React.ReactNode;
  files: React.ReactNode;
  surfaces: Partial<Record<Surface, React.ReactNode>>;
}) {
  return <Canvas files={files} surfaces={surfaces} />;
}
function Canvas({ files, surfaces }: { files: React.ReactNode; surfaces: Partial<Record<Surface, React.ReactNode>> }) {
  const { root, slots } = useModuleRuntime(),
    { L, say, lang, active, studioModel: studio, trialModel: trial } = root;
  const { advancedTab: tab, advancedFiles: canvasFiles } = useUi();
  const [drawer, setDrawer] = useState<Drawer>(() => {
      const value = stored<Drawer>('pm-drawer', ['set', 'lib', 'log', 'plug'].includes(tab) ? (tab as Drawer) : null);
      return value && ['modules', 'templates', 'files', 'home', 'set', 'lib', 'log', 'plug'].includes(value)
        ? value
        : null;
    }),
    [flow, setFlow] = useState<ReactFlowInstance<StudioNode> | null>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(340);
  const handledFocus = useRef<typeof studio.focusRequest>(null);
  const flowElement = useRef<HTMLDivElement>(null),
    previousTab = useRef(tab),
    { addMenu, setAddMenu, pointer, reconnecting, positionAt, emptyCanvas, connectEnd, choices, choose } = useAddMenu(
      flow,
      flowElement,
      previousTab,
    ),
    { hide, plugin } = useUi(),
    plugins = usePlugins().plugins.filter(p => live(p, 'tab'));
  for (const n of studio.nodes) if (!slots.hosts.has(n.id)) slots.hosts.set(n.id, document.createElement('div'));
  for (const name of ['files', 'home', 'log', 'lib', 'plug', 'set'])
    if (!slots.hosts.has(`drawer:${name}`)) slots.hosts.set(`drawer:${name}`, document.createElement('div'));
  const previousFiles = useRef(canvasFiles);
  useEffect(() => {
    keep('pm-drawer', drawer);
    if (canvasFiles !== (drawer === 'files'))
      setSettings({
        advancedFiles: drawer === 'files',
        ...(root.workbench === 'advanced' ? { files: drawer === 'files' } : {}),
      });
  }, [drawer]);
  useEffect(() => {
    if (previousFiles.current !== canvasFiles) {
      previousFiles.current = canvasFiles;
      if (canvasFiles) setDrawer('files');
      else if (drawer === 'files') setDrawer(null);
    }
  }, [canvasFiles]);
  // Ctrl+S on the board saves the canvas. A document editor on the board saves its file instead and stops the key there.
  const saveCanvasKey = useRef(() => {});
  saveCanvasKey.current = () => {
    if (trial.enabled) void trial.saveCanvas();
  };
  useEffect(() => {
    if (root.workbench !== 'advanced') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveCanvasKey.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [root.workbench]);
  const toggle = (name: Drawer) => {
    setDrawer(d => (d === name ? null : name));
    if (name === 'files') setSettings({ files: true });
    if (name && ['home', 'lib', 'set', 'log', 'plug'].includes(name)) {
      previousTab.current = name as Tab;
      setSettings({ tab: name as Tab });
    }
  };
  useEffect(() => {
    if (previousTab.current === tab) return;
    previousTab.current = tab;
    if (['home', 'lib', 'set', 'log', 'plug'].includes(tab)) {
      setDrawer(tab as Drawer);
      return;
    }
    const role =
      tab === 'edit' ? (studio.nodes.some(n => n.data.role === 'reader' && n.data.visible) ? 'reader' : 'editor') : tab;
    const selected = studio.nodes.find(n => n.id === studio.selected && n.data.visible);
    if (
      selected &&
      (selected.data.role === role || (tab === 'edit' && ['editor', 'reader'].includes(selected.data.role)))
    )
      return;
    const existing = studio.nodes.find(n => n.data.role === role);
    if (existing) studio.open(existing.id);
    else studio.add(role);
  }, [tab]);

  // An open drawer lies over the left of the board, so fitting nodes to the whole board can put them under it.
  function besideDrawer(padding: number) {
    const covered = document.querySelector('.desk-drawer')?.getBoundingClientRect(),
      board = flowElement.current?.getBoundingClientRect();
    const hidden = covered && board ? Math.min(covered.right, board.right) - board.left : 0;
    return hidden > 0
      ? { top: padding, right: padding, bottom: padding, left: `${Math.ceil(hidden) + 16}px` as const }
      : padding;
  }
  useEffect(() => {
    if (root.workbench === 'advanced' && flow && studio.fitRequest !== studio.fitted) {
      const frame = requestAnimationFrame(() => {
        void flow
          .fitView({
            nodes: studio.fitNodes.length ? studio.fitNodes.map(id => ({ id })) : undefined,
            padding: besideDrawer(0.12),
            maxZoom: 1,
          })
          .then(() => studio.setFitted(studio.fitRequest));
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [flow, studio.fitRequest, studio.fitted, root.workbench]);
  useEffect(() => {
    if (root.workbench === 'advanced' && flow && studio.focusRequest && handledFocus.current !== studio.focusRequest) {
      const id = studio.focusRequest.id,
        n = studio.nodes.find(n => n.id === id);
      if (n?.data.placement === 'docked') {
        handledFocus.current = studio.focusRequest;
        slots.hosts.get(id)?.scrollIntoView?.({ block: 'nearest' });
        return;
      }
      const frame = requestAnimationFrame(() => {
        handledFocus.current = studio.focusRequest;
        void flow.fitView({ nodes: [{ id }], padding: besideDrawer(0.16), maxZoom: 1 });
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [flow, studio.focusRequest, root.workbench]);
  function add(role: ModuleKind) {
    studio.add(role);
    if (['editor', 'diff', 'audit', 'ver'].includes(role)) {
      const target = role === 'editor' ? 'edit' : (role as Tab);
      previousTab.current = target;
      setSettings({ tab: target });
    }
  }
  function openInstance(node: StudioNode) {
    studio.open(node.id);
    if (['editor', 'reader', 'diff', 'audit', 'ver'].includes(node.data.role)) {
      const target = node.data.role === 'editor' || node.data.role === 'reader' ? 'edit' : (node.data.role as Tab);
      previousTab.current = target;
      setSettings({ tab: target });
    }
  }
  function drag(e: React.DragEvent, payload: object) {
    e.dataTransfer.setData(STUDIO_DRAG, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  }
  function drop(e: React.DragEvent) {
    if (e.defaultPrevented) return;
    if (!flow) return;
    const documentId = e.dataTransfer.getData(FILE_DRAG);
    if (documentId && root.everything.some(d => d.id === documentId)) {
      e.preventDefault();
      studio.add('source', positionAt(e.clientX, e.clientY), { source: { ...emptySource(), documentId } });
      return;
    }
    try {
      const data = JSON.parse(e.dataTransfer.getData(STUDIO_DRAG));
      if (data.template && TEMPLATES.some(t => t[0] === data.template)) {
        e.preventDefault();
        studio.template(data.template, positionAt(e.clientX, e.clientY));
      } else if ((MODULES as readonly string[]).includes(data.role)) {
        e.preventDefault();
        studio.add(data.role, positionAt(e.clientX, e.clientY));
      }
    } catch {
      /* Not a module drag. */
    }
  }
  const rendered = studio.nodes.map(n => ({ ...n, hidden: !n.data.visible || n.data.placement === 'docked' }));
  const visibleIds = new Set(rendered.filter(n => !n.hidden).map(n => n.id));
  const drawerNames: Record<Exclude<Drawer, null>, string> = {
    modules: L('Module', 'Modules'),
    templates: 'Template',
    files: L('Tài liệu', 'Documents'),
    home: 'Workspace',
    set: L('Cài đặt', 'Settings'),
    lib: L('Thư viện', 'Library'),
    log: L('Nhật ký', 'Changelog'),
    plug: 'Plugin',
  };
  const flowLabels = useMemo<Partial<AriaLabelConfig>>(
    () => ({
      'controls.ariaLabel': L('Điều khiển canvas', 'Control Panel'),
      'controls.zoomIn.ariaLabel': L('Phóng to', 'Zoom In'),
      'controls.zoomOut.ariaLabel': L('Thu nhỏ', 'Zoom Out'),
      'controls.fitView.ariaLabel': L('Vừa khung canvas', 'Fit View'),
      'controls.interactive.ariaLabel': L('Bật/tắt tương tác', 'Toggle Interactivity'),
      'minimap.ariaLabel': L('Bản đồ thu nhỏ', 'Mini Map'),
      'handle.ariaLabel': L('Cổng nối', 'Handle'),
      'node.a11yDescription.default': L(
        'Nhấn Enter hoặc Space để chọn node. Nhấn Delete để xóa, Escape để hủy.',
        'Press enter or space to select a node. Press delete to remove it and escape to cancel.',
      ),
      'node.a11yDescription.keyboardDisabled': L(
        'Nhấn Enter hoặc Space để chọn node, dùng phím mũi tên để di chuyển. Nhấn Delete để xóa, Escape để hủy.',
        'Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.',
      ),
      'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) => {
        const directions: Record<string, string> = {
          left: 'sang trái',
          right: 'sang phải',
          up: 'lên trên',
          down: 'xuống dưới',
        };
        return L(
          `Đã di chuyển node đang chọn ${directions[direction] || direction}. Vị trí mới, x: ${x}, y: ${y}`,
          `Moved selected node ${direction}. New position, x: ${x}, y: ${y}`,
        );
      },
      'edge.a11yDescription.default': L(
        'Nhấn Enter hoặc Space để chọn dây nối. Nhấn Delete để xóa, Escape để hủy.',
        'Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.',
      ),
    }),
    [L],
  );
  return (
    <section className="studio graph-studio" aria-label={L('Xưởng tự do', 'Free canvas studio')}>
      <aside id="rail" aria-label={L('Thanh công cụ', 'Toolbar')} inert={trial.loading}>
        {(
          [
            ['modules', '◫'],
            ['templates', '▦'],
            ['files', '▤'],
            ['home', '⌂'],
            ['log', '≡'],
            ['lib', '▣'],
            ['plug', '◇'],
            ['set', '⚙'],
          ] as const
        )
          .filter(([name]) => !hide.includes(name as Tab))
          .map(([name, icon]) => (
            <button
              key={name}
              data-drawer={name}
              data-tab={['home', 'log', 'lib', 'plug', 'set'].includes(name) ? name : undefined}
              aria-label={drawerNames[name]}
              title={drawerNames[name]}
              aria-expanded={drawer === name}
              onClick={() => toggle(name)}
            >
              <span aria-hidden="true">{icon}</span>
            </button>
          ))}
      </aside>
      <div className="studio-toolbar">
        <strong>{say(AREAS[root.area].name)}</strong>
        <small>
          {root.workspaces.find(w => w.id === active)?.rootPath ||
            L('Chọn workspace để lưu board', 'Choose a workspace to save the board')}
        </small>
        <div className="studio-toolbar-actions">
          <button
            disabled={!trial.enabled}
            title={L('Lưu canvas (Ctrl+S)', 'Save canvas (Ctrl+S)')}
            onClick={() => void trial.saveCanvas()}
          >
            {L('Lưu canvas', 'Save canvas')}
          </button>
          <button
            disabled={!active || trial.busy}
            onClick={() => {
              if (
                !studio.nodes.some(n => n.data.params.dirty) ||
                window.confirm(
                  L(
                    'Tải lại board đã lưu và bỏ sửa module chưa lưu?',
                    'Reload the saved board and discard unsaved module edits?',
                  ),
                )
              )
                trial.reload();
            }}
          >
            {L('Tải lại board', 'Reload board')}
          </button>
          <button onClick={studio.arrange}>{L('Sắp xếp lại canvas', 'Reset canvas layout')}</button>
          <button onClick={() => void flow?.fitView({ padding: 0.12, maxZoom: 1 })}>
            {L('Vừa khung', 'Fit canvas')}
          </button>
        </div>
      </div>
      {drawer && (
        <aside
          className="desk-drawer"
          data-drawer={drawer}
          aria-label={drawerNames[drawer]}
          style={drawer === 'home' ? { width: workspaceWidth } : undefined}
          inert={trial.loading}
        >
          <header>
            <strong>{drawerNames[drawer]}</strong>
            <button aria-label={L('Đóng drawer', 'Close drawer')} onClick={() => setDrawer(null)}>
              ×
            </button>
          </header>
          <div className="drawer-content">
            {drawer === 'modules' ? (
              <>
                <p>
                  {L(
                    'Kéo template module ra board. Mỗi lần kéo tạo một instance riêng.',
                    'Drag a module template onto the board. Each drop creates a separate instance.',
                  )}
                </p>
                <nav>
                  {CATALOG.filter(role => !hide.includes((role === 'editor' ? 'edit' : role) as Tab)).map(role => (
                    <button
                      key={role}
                      draggable
                      data-tray-item={role}
                      data-tab={
                        ['editor', 'diff', 'audit', 'ver'].includes(role)
                          ? role === 'editor'
                            ? 'edit'
                            : role
                          : undefined
                      }
                      onDragStart={e => drag(e, { role })}
                      onClick={() => add(role)}
                    >
                      {say(NAMES[role])}
                      <small>
                        {ports(role)
                          .inputs.map(p => p.id)
                          .join(' · ') || L('Nguồn / nhập tại module', 'Source / local input')}{' '}
                        →{' '}
                        {ports(role)
                          .outputs.map(p => p.id)
                          .join(' · ') || L('Kết quả hiển thị', 'Displayed result')}
                      </small>
                    </button>
                  ))}
                </nav>
                <details>
                  <summary>{L('Các instance trên board', 'Board instances')}</summary>
                  {studio.nodes.map(n => (
                    <div className="instance-row" key={n.id}>
                      <button data-instance-open={n.id} onClick={() => openInstance(n)}>
                        {say(NAMES[n.data.role])} · {n.data.params.label || n.id.slice(-8)}
                        {!n.data.visible ? L(' (đã đóng)', ' (closed)') : ''}
                      </button>
                      <button
                        aria-label={`${L('Xóa instance', 'Remove instance')} ${n.id}`}
                        disabled={trial.nodeBusy(active, n.id)}
                        onClick={() => {
                          if (
                            !n.data.params.dirty ||
                            window.confirm(
                              L(
                                'Bỏ nội dung module chưa lưu và xóa instance khỏi board?',
                                'Discard unsaved module edits and remove this instance from the board?',
                              ),
                            )
                          )
                            studio.remove(n.id);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </details>
              </>
            ) : drawer === 'templates' ? (
              <nav>
                {TEMPLATES.map(([name, vi, en]) => (
                  <button
                    key={name}
                    draggable
                    data-template={name}
                    onDragStart={e => drag(e, { template: name })}
                    onClick={() => studio.template(name)}
                  >
                    {L(vi, en)}
                  </button>
                ))}
              </nav>
            ) : (
              <Slot id={`drawer:${drawer}`} />
            )}
          </div>
          {drawer === 'home' && <WorkspaceDrawerResizer width={workspaceWidth} resize={setWorkspaceWidth} />}
        </aside>
      )}
      <div
        className={`studio-work ${studio.nodes.some(n => n.data.visible && n.data.placement === 'docked') ? 'studio-has-dock' : ''}`}
        inert={trial.loading}
      >
        <div
          className="studio-flow"
          ref={flowElement}
          onPointerMoveCapture={e => {
            if (emptyCanvas(e.target)) pointer.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerLeave={() => {
            pointer.current = null;
          }}
          onDragOver={e => {
            if (e.dataTransfer.types.some(t => t === STUDIO_DRAG || t === FILE_DRAG)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={drop}
        >
          <ReactFlowProvider>
            <ReactFlow
              nodes={rendered}
              edges={studio.edges.map(e => ({ ...e, hidden: !visibleIds.has(e.source) || !visibleIds.has(e.target) }))}
              nodeTypes={nodeTypes}
              ariaLabelConfig={flowLabels}
              onNodeClick={(event, node) => {
                if (!(event.target as Element).closest('button, input, textarea, select, a, [contenteditable]'))
                  studio.avoidOverlap(node.id);
              }}
              onNodesChange={changes => {
                if (root.workbench === 'advanced') studio.onNodesChange(changes);
              }}
              onEdgesChange={studio.onEdgesChange}
              onConnectEnd={connectEnd}
              onReconnectStart={() => {
                reconnecting.current = true;
                setAddMenu(null);
              }}
              onReconnectEnd={() => {
                reconnecting.current = false;
              }}
              onMoveStart={() => setAddMenu(null)}
              onConnect={c => {
                studio.connect(c);
              }}
              onReconnect={(old, next) => {
                studio.connect(next, old.id);
              }}
              isValidConnection={c =>
                validConnection(
                  studio.nodes.map(n => ({ id: n.id, role: n.data.role })),
                  studio.edges,
                  { ...c, sourceHandle: c.sourceHandle || '', targetHandle: c.targetHandle || '' },
                  'id' in c ? c.id : undefined,
                )
              }
              onInit={setFlow}
              viewport={studio.viewport}
              onViewportChange={studio.setViewport}
              minZoom={0.2}
              maxZoom={1.6}
              onlyRenderVisibleElements={false}
              colorMode="system"
              aria-label={L('Canvas tài liệu', 'Document canvas')}
            >
              <Background gap={20} />
              <Controls showInteractive={false} />
            </ReactFlow>
          </ReactFlowProvider>
          {!studio.nodes.some(n => n.data.visible) && (
            <div className="board-empty">
              <h1>{L('Board văn bản', 'Text board')}</h1>
              <p>
                {L(
                  'Lấy đúng module cần dùng, nối các đầu vào theo chức năng.',
                  'Add the modules you need and connect their functional inputs.',
                )}
              </p>
              <button onClick={() => setDrawer('modules')}>{L('Mở module', 'Open modules')}</button>
              <button onClick={() => setDrawer('templates')}>{L('Chọn template', 'Choose a template')}</button>
            </div>
          )}
        </div>
        {studio.nodes.some(n => n.data.visible && n.data.placement === 'docked') && (
          <aside className="studio-dock" aria-label={L('Vùng gắn cạnh', 'Docked surfaces')}>
            {studio.nodes
              .filter(n => n.data.visible && n.data.placement === 'docked')
              .map(n => (
                <Slot key={n.id} id={n.id} />
              ))}
          </aside>
        )}
      </div>
      {addMenu && (
        <QuickAdd
          key={JSON.stringify(addMenu)}
          menu={addMenu}
          choices={choices}
          choose={choose}
          close={() => setAddMenu(null)}
        />
      )}
      <footer className="studio-status">
        <span>
          {trial.loading
            ? L('Đang khôi phục board…', 'Restoring board…')
            : studio.connectionError || trial.error || trial.notice
              ? say(studio.connectionError || trial.error || trial.notice)
              : L(
                  'Space: thêm tại con trỏ · thả cổng ra nền: tạo đích · Lưu canvas để giữ board',
                  'Space: add at cursor · drop output on canvas: create destination · save canvas to retain the board',
                )}
        </span>
        <span>
          {studio.nodes.length} module · {studio.edges.length} {L('dây nối', 'connections')}
        </span>
      </footer>
      {(['files', 'home', 'log', 'lib', 'plug', 'set'] as const).map(name =>
        createPortal(
          <div data-testid={`${name}-surface`} data-utility={name}>
            {name === 'files' ? (
              files
            ) : name === 'log' ? (
              <>
                <label>
                  {L('Workspace nhật ký', 'Changelog workspace')}
                  <select
                    aria-label={L('Workspace nhật ký', 'Changelog workspace')}
                    value={root.logWorkspace || active}
                    onChange={e => root.openLog(e.target.value)}
                  >
                    {root.workspaces.map(w => (
                      <option key={w.id} value={w.id}>
                        {w.rootPath}
                      </option>
                    ))}
                  </select>
                </label>
                <ChangelogPanel
                  key={root.logWorkspace || active}
                  visible={drawer === 'log'}
                  workspaceId={root.logWorkspace || active}
                  documents={root.everything.filter(d => d.workspaceId === (root.logWorkspace || active))}
                  recorded={root.recorded}
                />
              </>
            ) : name === 'plug' ? (
              <>
                <nav>
                  {plugins.map(p => (
                    <button
                      key={p.manifest.id}
                      data-plugin={p.manifest.id}
                      onClick={() => setSettings({ plugin: p.manifest.id })}
                    >
                      {textOf(p.manifest.contributes.tab!.title, lang)}
                    </button>
                  ))}
                </nav>
                {surfaces.plug}
              </>
            ) : (
              surfaces[name]
            )}
          </div>,
          slots.hosts.get(`drawer:${name}`)!,
          `drawer:${name}`,
        ),
      )}
      {studio.nodes
        .filter(n => ['home', 'log', 'lib', 'set', 'plug'].includes(n.data.role))
        .map(n =>
          createPortal(
            <ModuleView node={n} surfaces={surfaces} />,
            slots.hosts.get(n.id)!,
            `${active}:${n.id}:${n.data.role}`,
          ),
        )}
    </section>
  );
}
