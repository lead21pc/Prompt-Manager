import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Background, Controls, Handle, NodeResizer, Position, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import type { NodeProps, ReactFlowInstance, XYPosition } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../studio.css';
import '../canvas-app.css';
import '../graph.css';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { AREAS, setSettings, useUi } from '../settings';
import type { Pair, Tab } from '../settings';
import type { StudioNode, Surface } from '../sessions/studio-session';
import { MODULES, ports, emptySource, validConnection } from '../graph';
import type { ModuleKind, Port } from '../graph';
import { usePlugins } from '../plugin-host';
import { live, textOf } from '../plugin-types';
import { FILE_DRAG } from './FileTree';
import { ModuleRuntimeProvider, useModuleRuntime, useSourceContent, ComparisonModule, EditorModule, AuditModule } from './ModuleRuntime';
import TrialModule from './TrialModule';
import { api } from '../api';
import VersionModule from './VersionModule';
import ChangelogPanel from './ChangelogPanel';
import { Slot } from './module-slots';
import { keep, stored } from '../storage';

export const STUDIO_DRAG = 'application/x-promptmanager-node';
const NAMES: Record<ModuleKind, Pair> = {
  source: ['Nguồn văn bản', 'Text source'], editor: ['Soạn', 'Write'], reader: ['Đọc / sửa', 'Read / edit'], diff: ['So sánh', 'Compare'],
  delta: ['Diff hai phía', 'Two-sided diff'], 'delta-a': ['Diff A · phần bớt', 'Diff A · removed'], 'delta-b': ['Diff B · phần thêm', 'Diff B · added'],
  audit: ['Kiểm tra', 'Audit'], ver: ['Phiên bản', 'Versions'], config: ['Cấu hình chạy', 'Run configuration'], scenario: ['Tình huống thử', 'Trial scenario'], trial: ['Testing · phiên thử', 'Testing · trial'],
  home: ['Workspace', 'Workspace'], log: ['Nhật ký', 'Changelog'], lib: ['Thư viện', 'Library'], set: ['Cài đặt', 'Settings'], plug: ['Plugin', 'Plugin'],
};
const CATALOG: ModuleKind[] = ['source', 'editor', 'reader', 'diff', 'delta', 'delta-a', 'delta-b', 'audit', 'ver', 'trial', 'config', 'scenario'];
const TEMPLATES = [['write', 'Soạn văn bản', 'Write text'], ['compare', 'So sánh · hai phía', 'Compare · two sides'], ['quad', 'So sánh · 2×2', 'Compare · 2×2'], ['testing', 'Chuẩn bị phiên thử', 'Prepare a trial']] as const;
type Drawer = 'modules' | 'templates' | 'files' | 'home' | 'set' | 'lib' | 'log' | 'plug' | null;
function WorkspaceDrawerResizer({ width, resize }: { width: number; resize: (width: number) => void }) {
  const { L } = useUi(), drag = useRef<{ pointer: number; x: number; width: number; scale: number } | null>(null);
  function dimensions(handle: HTMLElement) {
    const panel = handle.parentElement!, rect = panel.getBoundingClientRect(), scale = rect.width / panel.offsetWidth;
    const max = Math.min(880, document.documentElement.clientWidth / scale - 54);
    return { width: rect.width / scale, scale, min: Math.min(270, max), max };
  }
  function apply(handle: HTMLElement, width: number) { const { min, max } = dimensions(handle); resize(Math.max(min, Math.min(max, width))); }
  return <div className="workspace-drawer-resizer" role="separator" aria-orientation="vertical" tabIndex={0}
    aria-label={L('Đổi chiều rộng bảng Workspace', 'Resize Workspace panel')} aria-valuemin={270} aria-valuemax={880} aria-valuenow={Math.round(width)}
    title={L('Kéo mép phải để đổi chiều rộng · phím trái/phải khi đang chọn', 'Drag the right edge to resize · left/right arrows when focused')}
    onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); const size = dimensions(e.currentTarget); drag.current = { pointer: e.pointerId, x: e.clientX, width: size.width, scale: size.scale }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={e => { const start = drag.current; if (start?.pointer === e.pointerId) apply(e.currentTarget, start.width + (e.clientX - start.x) / start.scale); }}
    onPointerUp={e => { if (drag.current?.pointer === e.pointerId) { drag.current = null; e.currentTarget.releasePointerCapture(e.pointerId); } }}
    onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
    onKeyDown={e => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return; e.preventDefault(); const { width, min, max } = dimensions(e.currentTarget), step = e.shiftKey ? 64 : 24; apply(e.currentTarget, e.key === 'Home' ? min : e.key === 'End' ? max : width + (e.key === 'ArrowLeft' ? -step : step)); }} />;
}
function Connector({ port, direction }: { port: Port; direction: 'source' | 'target' }) {
  const { lang } = useUi(), title = port.label.split(' / ')[lang === 'en' ? 1 : 0] || port.label;
  return <div className={`module-port port-${port.type} port-${direction}`}><Handle id={port.id} type={direction} position={direction === 'source' ? Position.Right : Position.Left} data-port={port.id} data-direction={direction} /><span>{title}</span></div>;
}
function StudioNodeView({ id, data, selected }: NodeProps<StudioNode>) {
  const { say, L, studioModel: studio } = useWorkspaceSession(), title = `${say(NAMES[data.role])}${data.params.label ? ` · ${data.params.label}` : ''}`, p = ports(data.role);
  return <article className={`studio-node studio-node-${data.role}`} data-module-kind={data.role} onPointerDownCapture={() => studio.select(id)}>
    <NodeResizer isVisible={selected} minWidth={data.role === 'source' ? 260 : 360} minHeight={180} />
    <div className="studio-grip"><span aria-hidden="true">⠿</span><h2>{title}</h2><small title={id}>{id.slice(0, 12)}</small><button className="node-close nodrag nopan" aria-label={`${L('Đóng node', 'Close node')} ${title}`} onClick={() => studio.close(id)}>×</button></div>
    {!!(p.inputs.length || p.outputs.length) && <div className="module-ports"><div>{p.inputs.map(port => <Connector key={port.id} port={port} direction="target" />)}</div><div>{p.outputs.map(port => <Connector key={port.id} port={port} direction="source" />)}</div></div>}
    <div className="studio-node-body nowheel"><Slot id={id} /></div>
  </article>;
}
const nodeTypes = { studio: StudioNodeView };
function InputConnections({ node }: { node: StudioNode }) {
  const { root } = useModuleRuntime(), { studioModel: studio, L, say } = root, inputs = ports(node.data.role).inputs;
  return inputs.length ? <details className="module-connections"><summary>{L('Đầu vào và dây nối', 'Inputs and connections')}</summary>{inputs.map(port => {
    const edge = studio.edges.find(e => e.target === node.id && e.targetHandle === port.id);
    return <label key={port.id}>{port.label.split(' / ')[root.lang === 'en' ? 1 : 0] || port.label}<select aria-label={`${L('Đầu vào', 'Input')} ${port.id}`} value={edge ? `${edge.source}::${edge.sourceHandle}` : ''} onChange={e => {
      if (!e.target.value) { studio.disconnect(node.id, port.id); return; }
      const at = e.target.value.lastIndexOf('::'); studio.connect({ source: e.target.value.slice(0, at), sourceHandle: e.target.value.slice(at + 2), target: node.id, targetHandle: port.id });
    }}><option value="">{L('Chưa nối · dùng giá trị tại module nếu có', 'Unconnected · use local input if provided')}</option>{studio.nodes.filter(n => n.id !== node.id).flatMap(n => ports(n.data.role).outputs.filter(p => p.type === port.type).map(p => <option key={`${n.id}::${p.id}`} value={`${n.id}::${p.id}`}>{say(NAMES[n.data.role])} {n.data.params.label || n.id.slice(-6)} · {p.label.split(' / ')[root.lang === 'en' ? 1 : 0] || p.label}</option>))}</select></label>;
  })}</details> : null;
}
function SourceModule({ node }: { node: StudioNode }) {
  const { root } = useModuleRuntime(), { L, studioModel: studio, everything } = root, side = node.data.params.source || emptySource(), content = useSourceContent(side);
  const [revisions, setRevisions] = useState<{ id: string; observedAt: string }[]>([]);
  useEffect(() => { let active = true; setRevisions([]); if (side.documentId) void api<typeof revisions>(`/documents/${side.documentId}/revisions`).then(data => { if (active) setRevisions(data); }, () => {}); return () => { active = false; }; }, [side.documentId, content.hash]);
  const patch = (value: Partial<typeof side>) => studio.patch(node.id, { source: { ...side, ...value } });
  const suffix = node.data.params.label || node.id.slice(-6);
  return <div className="studio-source module-source"><label>{L('Nguồn', 'Source')} {suffix}<select aria-label={`${L('Nguồn canvas', 'Canvas source')} ${suffix}`} value={side.documentId} onChange={e => patch({ documentId: e.target.value, revisionId: '' })}><option value="">{L('Văn bản dán', 'Pasted text')}</option>{everything.map(d => <option key={d.id} value={d.id}>{d.relativePath} · {root.folder(d.workspaceId)}{d.missing ? L(' (mất file)', ' (missing)') : ''}</option>)}</select></label>
    {side.documentId && <select aria-label={`${L('Revision canvas', 'Canvas revision')} ${suffix}`} value={side.revisionId} onChange={e => patch({ revisionId: e.target.value })}><option value="">CURRENT</option>{revisions.map(rev => <option key={rev.id} value={rev.id}>{root.when(rev.observedAt)} · {rev.id.slice(0, 8)}</option>)}</select>}
    <textarea aria-label={`${L('Bản đầy đủ', 'Complete source')} ${suffix}`} spellCheck={false} readOnly={!!side.documentId} value={side.documentId ? content.content : side.text} onChange={e => patch({ text: e.target.value })} />
    {content.error && <p role="alert">{root.say(content.error)}</p>}<small>{content.content.length} {L('ký tự · bản đầy đủ', 'characters · complete source')}</small>
    <button onClick={() => studio.add('editor', undefined, { source: side, documentId: side.revisionId ? '' : side.documentId })}>{L('Mở panel soạn từ nguồn', 'Open a Write panel from source')}</button>
  </div>;
}
function DeltaModule({ node }: { node: StudioNode }) {
  const { root, input } = useModuleRuntime(), v = input(node.id, 'result'), result = v?.type === 'comparison' ? v.result : null, { L } = root;
  const sides = node.data.role === 'delta-a' ? ['old'] as const : node.data.role === 'delta-b' ? ['new'] as const : ['old', 'new'] as const;
  return <section className={`studio-delta ${sides.length === 1 ? 'single-delta' : ''}`} aria-label={L('Nội dung thay đổi', 'Changed content')}>
    <div className="studio-delta-head">{sides.map(side => <strong key={side}>{side === 'old' ? '− A' : '+ B'} · {side === 'old' ? L('Phần bớt', 'Removed') : L('Phần thêm', 'Added')}</strong>)}</div>
    {!result ? <p className="pad">{L('Nối kết quả từ một module So sánh đã phân giải A/B.', 'Connect the result of a Compare module with resolved A/B inputs.')}</p> : !result.facts.length ? <p>{L('Không có thay đổi.', 'No changes.')}</p> : result.facts.map((fact, i) => <div key={fact.id} className="studio-delta-group" data-testid="delta-group" data-fact={fact.id}>{sides.map(side => { const rows = result.rows.filter(row => row.factId === fact.id && row.type !== 'unchanged'), text = rows.map(row => side === 'old' ? row.oldText : row.newText).filter(t => t !== undefined), range = side === 'old' ? fact.oldRange : fact.newRange; return <div key={side} data-side={side}><small>{i + 1} · {side === 'old' ? 'A' : 'B'} · {range ? `${range.start}–${range.end}` : '—'}</small><pre>{text.length ? text.join('\n') : '—'}</pre></div>; })}</div>)}
    <small>{L('Chỉ hiển thị thay đổi. Đầu vào Testing vẫn là bản đầy đủ.', 'Shows changes only. Testing still receives complete sources.')}</small>
  </section>;
}
export function ModuleView({ node, surfaces = {} }: { node: StudioNode; surfaces?: Partial<Record<Surface, React.ReactNode>> }) {
  const { root } = useModuleRuntime(), role = node.data.role;
  const activate = () => { root.studioModel.select(node.id); const tab = role === 'editor' || role === 'reader' ? 'edit' : role; if (['edit', 'diff', 'audit', 'ver'].includes(tab) && root.tab !== tab) setSettings({ tab: tab as Tab }); };
  return <div data-node-instance={node.id} data-testid={`${role}-surface`} className="studio-surface nodrag nopan nowheel" onFocusCapture={activate}>
    <div className="studio-surface-head"><strong>{root.say(NAMES[role])}</strong><div className="studio-placement"><button aria-pressed={node.data.placement === 'floating'} onClick={() => root.studioModel.place(node.id, 'floating')}>{root.L('Tách node', 'Float node')}</button><button aria-pressed={node.data.placement === 'docked'} onClick={() => root.studioModel.place(node.id, 'docked')}>{root.L('Gắn cạnh', 'Dock beside canvas')}</button></div><button className="node-close" aria-label={`${root.L('Đóng vùng', 'Close surface')} ${root.say(NAMES[role])}`} onClick={() => root.studioModel.close(node.id)}>×</button></div>
    <InputConnections node={node} />
    {role === 'source' ? <SourceModule node={node} /> : role === 'editor' || role === 'reader' ? <EditorModule node={node} /> : role === 'diff' ? <ComparisonModule node={node} /> : role === 'audit' ? <AuditModule node={node} /> : role === 'ver' ? <VersionModule node={node} /> : role.startsWith('delta') ? <DeltaModule node={node} /> : ['config', 'scenario', 'trial'].includes(role) ? <TrialModule node={node} /> : <div className="studio-tool-content">{surfaces[role as Surface]}</div>}
  </div>;
}
export default function StudioCanvas({ children: _children, controls: _controls, files, surfaces }: { children: React.ReactNode; controls: React.ReactNode; files: React.ReactNode; surfaces: Partial<Record<Surface, React.ReactNode>> }) {
  return <Canvas files={files} surfaces={surfaces} />;
}
function Canvas({ files, surfaces }: { files: React.ReactNode; surfaces: Partial<Record<Surface, React.ReactNode>> }) {
  const { root, slots } = useModuleRuntime(), { L, say, lang, tab, active, studioModel: studio, trialModel: trial } = root;
  const [drawer, setDrawer] = useState<Drawer>(() => { const value = stored<Drawer>('pm-drawer', ['set', 'lib', 'log', 'plug'].includes(tab) ? tab as Drawer : null); return value && ['modules', 'templates', 'files', 'home', 'set', 'lib', 'log', 'plug'].includes(value) ? value : null; }), [flow, setFlow] = useState<ReactFlowInstance<StudioNode> | null>(null);
  const [workspaceWidth, setWorkspaceWidth] = useState(340);
  const flowElement = useRef<HTMLDivElement>(null), previousTab = useRef(tab), { hide, plugin } = useUi(), plugins = usePlugins().plugins.filter(p => live(p, 'tab'));
  for (const n of studio.nodes) if (!slots.hosts.has(n.id)) slots.hosts.set(n.id, document.createElement('div'));
  for (const name of ['files', 'home', 'log', 'lib', 'plug', 'set']) if (!slots.hosts.has(`drawer:${name}`)) slots.hosts.set(`drawer:${name}`, document.createElement('div'));
  const previousFiles = useRef(root.files);
  useEffect(() => { keep('pm-drawer', drawer); if (root.files !== (drawer === 'files')) setSettings({ files: drawer === 'files' }); }, [drawer]);
  useEffect(() => { if (previousFiles.current !== root.files) { previousFiles.current = root.files; if (root.files) setDrawer('files'); else if (drawer === 'files') setDrawer(null); } }, [root.files]);
  const toggle = (name: Drawer) => { setDrawer(d => d === name ? null : name); if (name === 'files') setSettings({ files: true }); if (name && ['home', 'lib', 'set', 'log', 'plug'].includes(name)) { previousTab.current = name as Tab; setSettings({ tab: name as Tab }); } };
  useEffect(() => {
    if (previousTab.current === tab) return; previousTab.current = tab;
    if (['home', 'lib', 'set', 'log', 'plug'].includes(tab)) { setDrawer(tab as Drawer); return; }
    const role = tab === 'edit' ? studio.nodes.some(n => n.data.role === 'reader' && n.data.visible) ? 'reader' : 'editor' : tab;
    const selected = studio.nodes.find(n => n.id === studio.selected && n.data.visible);
    if (selected && (selected.data.role === role || tab === 'edit' && ['editor', 'reader'].includes(selected.data.role))) return;
    const existing = studio.nodes.find(n => n.data.role === role); if (existing) studio.open(existing.id); else studio.add(role);
  }, [tab]);

  useEffect(() => { if (flow && studio.fitRequest !== studio.fitted) { const frame = requestAnimationFrame(() => { void flow.fitView({ nodes: studio.fitNodes.length ? studio.fitNodes.map(id => ({ id })) : undefined, padding: .12, maxZoom: 1 }).then(() => studio.setFitted(studio.fitRequest)); }); return () => cancelAnimationFrame(frame); } }, [flow, studio.fitRequest, studio.fitted]);
  useEffect(() => { if (flow && studio.focusRequest) { const id = studio.focusRequest.id, n = studio.nodes.find(n => n.id === id); if (n?.data.placement === 'docked') { slots.hosts.get(id)?.scrollIntoView?.({ block: 'nearest' }); return; } const frame = requestAnimationFrame(() => { void flow.fitView({ nodes: [{ id }], padding: .16, maxZoom: 1 }); }); return () => cancelAnimationFrame(frame); } }, [flow, studio.focusRequest]);
  function add(role: ModuleKind) { studio.add(role); if (['editor', 'diff', 'audit', 'ver'].includes(role)) { const target = role === 'editor' ? 'edit' : role as Tab; previousTab.current = target; setSettings({ tab: target }); } }
  function openInstance(node: StudioNode) {
    studio.open(node.id);
    if (['editor', 'reader', 'diff', 'audit', 'ver'].includes(node.data.role)) { const target = node.data.role === 'editor' || node.data.role === 'reader' ? 'edit' : node.data.role as Tab; previousTab.current = target; setSettings({ tab: target }); }
  }
  function drag(e: React.DragEvent, payload: object) { e.dataTransfer.setData(STUDIO_DRAG, JSON.stringify(payload)); e.dataTransfer.effectAllowed = 'copy'; }
  function positionAt(x: number, y: number): XYPosition { const el = flowElement.current!, rect = el.getBoundingClientRect(), scale = rect.width / el.offsetWidth; return flow!.screenToFlowPosition({ x: rect.left + (x - rect.left) / scale, y: rect.top + (y - rect.top) / scale }); }
  function drop(e: React.DragEvent) {
    if (e.defaultPrevented) return;
    if (!flow) return; const documentId = e.dataTransfer.getData(FILE_DRAG);
    if (documentId && root.everything.some(d => d.id === documentId)) { e.preventDefault(); studio.add('source', positionAt(e.clientX, e.clientY), { source: { ...emptySource(), documentId } }); return; }
    try { const data = JSON.parse(e.dataTransfer.getData(STUDIO_DRAG)); if (data.template && TEMPLATES.some(t => t[0] === data.template)) { e.preventDefault(); studio.template(data.template, positionAt(e.clientX, e.clientY)); } else if ((MODULES as readonly string[]).includes(data.role)) { e.preventDefault(); studio.add(data.role, positionAt(e.clientX, e.clientY)); } } catch { /* Not a module drag. */ }
  }
  const rendered = studio.nodes.map(n => ({ ...n, hidden: !n.data.visible || n.data.placement === 'docked' }));
  const visibleIds = new Set(rendered.filter(n => !n.hidden).map(n => n.id));
  const drawerNames: Record<Exclude<Drawer, null>, string> = { modules: L('Module', 'Modules'), templates: 'Template', files: L('Tài liệu', 'Documents'), home: 'Workspace', set: L('Cài đặt', 'Settings'), lib: L('Thư viện', 'Library'), log: L('Nhật ký', 'Changelog'), plug: 'Plugin' };
  return <section className="studio graph-studio" aria-label={L('Xưởng tự do', 'Free canvas studio')}>
    <aside id="rail" aria-label={L('Thanh công cụ', 'Toolbar')} inert={trial.loading}>{([['modules', '◫'], ['templates', '▦'], ['files', '▤'], ['home', '⌂'], ['log', '≡'], ['lib', '▣'], ['plug', '◇'], ['set', '⚙']] as const).filter(([name]) => !hide.includes(name as Tab)).map(([name, icon]) => <button key={name} data-drawer={name} data-tab={['home', 'log', 'lib', 'plug', 'set'].includes(name) ? name : undefined} aria-label={drawerNames[name]} title={drawerNames[name]} aria-expanded={drawer === name} onClick={() => toggle(name)}><span aria-hidden="true">{icon}</span></button>)}</aside>
    <div className="studio-toolbar"><strong>{say(AREAS[root.area].name)}</strong><small>{root.workspaces.find(w => w.id === active)?.rootPath || L('Chọn workspace để lưu board', 'Choose a workspace to save the board')}</small><div className="studio-toolbar-actions"><button disabled={!trial.enabled} onClick={() => void trial.saveCanvas()}>{L('Lưu canvas', 'Save canvas')}</button><button disabled={!active || trial.busy} onClick={() => { if (!studio.nodes.some(n => n.data.params.dirty) || window.confirm(L('Tải lại board đã lưu và bỏ sửa module chưa lưu?', 'Reload the saved board and discard unsaved module edits?'))) trial.reload(); }}>{L('Tải lại board', 'Reload board')}</button><button onClick={studio.arrange}>{L('Sắp xếp lại canvas', 'Reset canvas layout')}</button><button onClick={() => void flow?.fitView({ padding: .12, maxZoom: 1 })}>{L('Vừa khung', 'Fit canvas')}</button></div></div>
    {drawer && <aside className="desk-drawer" data-drawer={drawer} aria-label={drawerNames[drawer]} style={drawer === 'home' ? { width: workspaceWidth } : undefined} inert={trial.loading}><header><strong>{drawerNames[drawer]}</strong><button aria-label={L('Đóng drawer', 'Close drawer')} onClick={() => setDrawer(null)}>×</button></header>
      <div className="drawer-content">{drawer === 'modules' ? <><p>{L('Kéo template module ra board. Mỗi lần kéo tạo một instance riêng.', 'Drag a module template onto the board. Each drop creates a separate instance.')}</p><nav>{CATALOG.filter(role => !hide.includes((role === 'editor' ? 'edit' : role) as Tab)).map(role => <button key={role} draggable data-tray-item={role} data-tab={['editor', 'diff', 'audit', 'ver'].includes(role) ? role === 'editor' ? 'edit' : role : undefined} onDragStart={e => drag(e, { role })} onClick={() => add(role)}>{say(NAMES[role])}<small>{ports(role).inputs.map(p => p.id).join(' · ') || L('Nguồn / nhập tại module', 'Source / local input')} → {ports(role).outputs.map(p => p.id).join(' · ') || L('Kết quả hiển thị', 'Displayed result')}</small></button>)}</nav><details><summary>{L('Các instance trên board', 'Board instances')}</summary>{studio.nodes.map(n => <div className="instance-row" key={n.id}><button data-instance-open={n.id} onClick={() => openInstance(n)}>{say(NAMES[n.data.role])} · {n.data.params.label || n.id.slice(-8)}{!n.data.visible ? L(' (đã đóng)', ' (closed)') : ''}</button><button aria-label={`${L('Xóa instance', 'Remove instance')} ${n.id}`} disabled={trial.nodeBusy(active, n.id)} onClick={() => { if (!n.data.params.dirty || window.confirm(L('Bỏ nội dung module chưa lưu và xóa instance khỏi board?', 'Discard unsaved module edits and remove this instance from the board?'))) studio.remove(n.id); }}>×</button></div>)}</details></> : drawer === 'templates' ? <nav>{TEMPLATES.map(([name, vi, en]) => <button key={name} draggable data-template={name} onDragStart={e => drag(e, { template: name })} onClick={() => studio.template(name)}>{L(vi, en)}</button>)}</nav> : <Slot id={`drawer:${drawer}`} />}</div>
      {drawer === 'home' && <WorkspaceDrawerResizer width={workspaceWidth} resize={setWorkspaceWidth} />}
    </aside>}
    <div className={`studio-work ${studio.nodes.some(n => n.data.visible && n.data.placement === 'docked') ? 'studio-has-dock' : ''}`} inert={trial.loading}><div className="studio-flow" ref={flowElement} onDragOver={e => { if (e.dataTransfer.types.some(t => t === STUDIO_DRAG || t === FILE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={drop}>
      <ReactFlowProvider><ReactFlow nodes={rendered} edges={studio.edges.map(e => ({ ...e, hidden: !visibleIds.has(e.source) || !visibleIds.has(e.target) }))} nodeTypes={nodeTypes} onNodesChange={studio.onNodesChange} onEdgesChange={studio.onEdgesChange} onConnect={c => { studio.connect(c); }} onReconnect={(old, next) => { studio.connect(next, old.id); }} isValidConnection={c => validConnection(studio.nodes.map(n => ({ id: n.id, role: n.data.role })), studio.edges, { ...c, sourceHandle: c.sourceHandle || '', targetHandle: c.targetHandle || '' }, 'id' in c ? c.id : undefined)} onInit={setFlow} viewport={studio.viewport} onViewportChange={studio.setViewport} minZoom={.2} maxZoom={1.6} onlyRenderVisibleElements={false} colorMode="system" aria-label={L('Canvas tài liệu', 'Document canvas')}><Background gap={20} /><Controls showInteractive={false} /></ReactFlow></ReactFlowProvider>
      {!studio.nodes.some(n => n.data.visible) && <div className="board-empty"><h1>{L('Board văn bản', 'Text board')}</h1><p>{L('Lấy đúng module cần dùng, nối các đầu vào theo chức năng.', 'Add the modules you need and connect their functional inputs.')}</p><button onClick={() => setDrawer('modules')}>{L('Mở module', 'Open modules')}</button><button onClick={() => setDrawer('templates')}>{L('Chọn template', 'Choose a template')}</button></div>}
    </div>{studio.nodes.some(n => n.data.visible && n.data.placement === 'docked') && <aside className="studio-dock" aria-label={L('Vùng gắn cạnh', 'Docked surfaces')}>{studio.nodes.filter(n => n.data.visible && n.data.placement === 'docked').map(n => <Slot key={n.id} id={n.id} />)}</aside>}</div>
    <footer className="studio-status"><span>{trial.loading ? L('Đang khôi phục board…', 'Restoring board…') : studio.connectionError || trial.error || trial.notice ? say(studio.connectionError || trial.error || trial.notice) : L('Kéo dây theo cổng · đóng panel giữ phiên · Lưu canvas để giữ board', 'Connect typed ports · closing keeps sessions · save canvas to retain the board')}</span><span>{studio.nodes.length} module · {studio.edges.length} {L('dây nối', 'connections')}</span></footer>
    {(['files', 'home', 'log', 'lib', 'plug', 'set'] as const).map(name => createPortal(<div data-testid={`${name}-surface`} data-utility={name}>
      {name === 'files' ? files : name === 'log' ? <><label>{L('Workspace nhật ký', 'Changelog workspace')}<select aria-label={L('Workspace nhật ký', 'Changelog workspace')} value={root.logWorkspace || active} onChange={e => root.openLog(e.target.value)}>{root.workspaces.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}</select></label><ChangelogPanel key={root.logWorkspace || active} visible={drawer === 'log'} workspaceId={root.logWorkspace || active} documents={root.everything.filter(d => d.workspaceId === (root.logWorkspace || active))} recorded={root.recorded} /></> : name === 'plug' ? <><nav>{plugins.map(p => <button key={p.manifest.id} data-plugin={p.manifest.id} onClick={() => setSettings({ plugin: p.manifest.id })}>{textOf(p.manifest.contributes.tab!.title, lang)}</button>)}</nav>{surfaces.plug}</> : surfaces[name]}
      {name === 'set' && <div id="switches"><div role="group" aria-label="Ngôn ngữ / Language"><button aria-label="Tiếng Việt" onClick={() => setSettings({ lang: 'vi' })}>VI</button><button aria-label="English" onClick={() => setSettings({ lang: 'en' })}>EN</button></div><div role="group" aria-label={L('Chế độ', 'Mode')}><button onClick={() => setSettings({ adv: false })}>{L('Đơn giản', 'Simple')}</button><button onClick={() => setSettings({ adv: true })}>{L('Nâng cao', 'Advanced')}</button></div></div>}
    </div>, slots.hosts.get(`drawer:${name}`)!, `drawer:${name}`))}
    {studio.nodes.filter(n => ['home', 'log', 'lib', 'set', 'plug'].includes(n.data.role)).map(n => createPortal(<ModuleView node={n} surfaces={surfaces} />, slots.hosts.get(n.id)!, `${active}:${n.id}:${n.data.role}`))}
  </section>;
}
