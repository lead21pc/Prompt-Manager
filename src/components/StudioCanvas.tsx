import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Background, Controls, Handle, NodeResizer, Position, ReactFlow, ReactFlowProvider, useUpdateNodeInternals } from '@xyflow/react';
import type { NodeProps, ReactFlowInstance, XYPosition } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../studio.css';
import '../canvas-app.css';
import { api } from '../api';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { AREAS, setSettings, toMessage, useUi } from '../settings';
import type { Message, Pair, Tab } from '../settings';
import { isSurface, SURFACES } from '../sessions/studio-session';
import type { CanvasItem, Placement, StudioNode, Surface } from '../sessions/studio-session';
import type { ComparisonSide, SideName } from '../sessions/comparison-selection';
import { usePlugins } from '../plugin-host';
import { live, textOf } from '../plugin-types';
import { FILE_DRAG } from './FileTree';
import StudioDelta from './StudioDelta';
import { ConfigNode, ScenarioNode, ManifestNode } from './TrialNodes';

export const STUDIO_DRAG = 'application/x-promptmanager-node';
const TOOLS: { id: CanvasItem; tab: Tab; name: Pair; icon: string }[] = [
  { id: 'home', tab: 'home', name: ['Trang đầu', 'Home'], icon: '⌂' },
  { id: 'editor', tab: 'edit', name: ['Soạn', 'Write'], icon: '⌘' },
  { id: 'diff', tab: 'diff', name: ['So sánh', 'Compare'], icon: '⇄' },
  { id: 'audit', tab: 'audit', name: ['Kiểm tra', 'Audit'], icon: '◎' },
  { id: 'log', tab: 'log', name: ['Nhật ký', 'Changelog'], icon: '≡' },
  { id: 'ver', tab: 'ver', name: ['Phiên bản', 'Versions'], icon: '⑂' },
  { id: 'lib', tab: 'lib', name: ['Thư viện', 'Library'], icon: '▤' },
  { id: 'set', tab: 'set', name: ['Cài đặt', 'Settings'], icon: '⚙' },
];
const NAMES: Record<Surface | 'A' | 'B' | 'editor', Pair> = {
  A: ['Bản A · nền', 'Source A · baseline'], B: ['Bản B · đề xuất', 'Source B · proposal'], editor: ['Editor chính', 'Main Editor'],
  delta: ['Nội dung thay đổi', 'Changed content'], reader: ['Đọc / sửa', 'Read / edit'],
  home: ['Workspace', 'Workspace'], diff: ['So sánh', 'Compare'], audit: ['Kiểm tra', 'Audit'], log: ['Nhật ký', 'Changelog'],
  ver: ['Phiên bản', 'Versions'], lib: ['Thư viện', 'Library'], set: ['Cài đặt', 'Settings'], plug: ['Plugin', 'Plugin'],
  config: ['Cấu hình chạy', 'Run configuration'], scenario: ['Tình huống thử', 'Trial scenario'], trial: ['Phiên thử đã lưu', 'Saved trials'],
};
type Source = { text: string; error: Message; loading: boolean };
type ScrollPosition = { element: HTMLElement; top: number; left: number };
type CanvasContext = {
  hosts: Record<Surface, HTMLDivElement>; parking: HTMLDivElement; sources: Record<SideName, Source>;
  positions: Map<Surface, ScrollPosition[]>; move: (surface: Surface, placement: Placement) => void;
  close: (id: CanvasItem) => void; controls: React.ReactNode;
};
const Context = createContext<CanvasContext | null>(null);
function useSource(side: ComparisonSide): Source {
  const { everything } = useWorkspaceSession(), current = everything.find(d => d.id === side.documentId)?.currentHash || '';
  const key = `${side.documentId}/${side.revisionId}/${current}`;
  const [loaded, setLoaded] = useState<Source & { key: string }>({ key: '', text: '', error: '', loading: true });
  useEffect(() => {
    if (!side.documentId) return;
    const abort = new AbortController(); setLoaded({ key, text: '', error: '', loading: true });
    void api<{ content: string }>(side.revisionId ? `/revisions/${side.revisionId}` : `/documents/${side.documentId}`, undefined, undefined, abort.signal)
      .then(data => { if (!abort.signal.aborted) setLoaded({ key, text: data.content.replace(/\r\n/g, '\n'), error: '', loading: false }); })
      .catch(e => { if (!abort.signal.aborted) setLoaded({ key, text: '', error: toMessage(e), loading: false }); });
    return () => abort.abort();
  }, [key]);
  return !side.documentId ? { text: side.text, error: '', loading: false } : loaded.key === key ? loaded : { text: '', error: '', loading: true };
}
function Slot({ surface }: { surface: Surface }) {
  const { hosts, positions, parking } = useContext(Context)!, mounted = useRef<HTMLDivElement | null>(null);
  const attach = useCallback((element: HTMLDivElement | null) => {
    const host = hosts[surface];
    if (!element) { if (host.parentElement === mounted.current) parking.appendChild(host); mounted.current = null; return; }
    mounted.current = element; element.appendChild(host);
    const restore = () => { if (host.parentElement === element) for (const p of positions.get(surface) || []) { p.element.scrollTop = p.top; p.element.scrollLeft = p.left; } };
    restore(); requestAnimationFrame(restore);
  }, [hosts, positions, parking, surface]);
  return <div className="studio-slot" data-slot={surface} ref={attach} />;
}
function PlacementButtons({ surface }: { surface: Surface }) {
  const { L, studioModel: { placement } } = useWorkspaceSession(), { move } = useContext(Context)!;
  const choices: [Placement, string][] = [['embedded', L('Gắn vào Editor', 'Embed in Editor')], ['floating', L('Tách node', 'Detach node')], ['docked', L('Gắn cạnh', 'Dock beside canvas')]];
  return <div className="studio-placement nodrag nopan" role="group" aria-label={surface === 'delta' ? L('Bố trí thay đổi', 'Change layout') : surface === 'reader' ? L('Bố trí vùng đọc/sửa', 'Reader layout') : L('Bố trí vùng làm việc', 'Surface layout')}>
    {choices.map(([value, name]) => <button key={value} aria-pressed={placement[surface] === value} onClick={() => move(surface, value)}>{name}</button>)}
  </div>;
}
function SourceNode({ side }: { side: SideName }) {
  const { L, say, when, comparison, comparisonModel: model, everything, folder, studioModel } = useWorkspaceSession();
  const { sources, move } = useContext(Context)!, value = comparison[side], name = side === 'left' ? 'A' : 'B', source = sources[side];
  const change = (patch: Partial<ComparisonSide>) => model.changeSide(side, { ...value, ...patch });
  return <div className="studio-source nodrag nopan nowheel" onDragOver={e => { if (e.dataTransfer.types.includes(FILE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
    onDrop={e => { const id = e.dataTransfer.getData(FILE_DRAG); if (id && everything.some(d => d.id === id)) { e.preventDefault(); e.stopPropagation(); change({ documentId: id, revisionId: '' }); } }}>
    <label>{L('Tài liệu', 'Document')} {name}<select aria-label={`${L('Nguồn canvas', 'Canvas source')} ${name}`} value={value.documentId} onChange={e => change({ documentId: e.target.value, revisionId: '' })}>
      <option value="">{L('Văn bản dán', 'Pasted text')}</option>{everything.map(d => <option key={d.id} value={d.id}>{d.relativePath} · {folder(d.workspaceId)}{d.missing ? L(' (mất file)', ' (missing file)') : ''}</option>)}
    </select></label>
    {value.documentId && <select aria-label={`${L('Revision canvas', 'Canvas revision')} ${name}`} value={value.revisionId} onChange={e => change({ revisionId: e.target.value })}>
      <option value="">{L('CURRENT · file trên đĩa', 'CURRENT · file on disk')}</option>{(model.histories[value.documentId] || []).map(r => <option key={r.id} value={r.id}>{when(r.observedAt)} · {r.id.slice(0, 8)}</option>)}
    </select>}
    <textarea aria-label={`${L('Bản đầy đủ', 'Complete source')} ${name}`} readOnly={!!value.documentId} value={source.text} spellCheck={false}
      placeholder={source.loading ? L('Đang đọc…', 'Reading…') : L('Dán bản đầy đủ tại đây', 'Paste the complete source here')} onChange={e => change({ text: e.target.value })} />
    {source.error && <p role="alert">{say(source.error)}</p>}<small>{source.text.length.toLocaleString()} {L('ký tự · bản đầy đủ', 'characters · complete source')}</small>
    <button onClick={() => { studioModel.setReading(side); move('reader', 'docked'); }}>{L(`Mở bản ${name} đầy đủ`, `Read complete ${name}`)}</button>
  </div>;
}
function FileNode({ documentId }: { documentId: string }) {
  const { L, say, everything, comparison, comparisonModel, openDocument, studioModel } = useWorkspaceSession(), doc = everything.find(d => d.id === documentId);
  const source = useSource({ documentId, revisionId: '', text: '' });
  return <div className="studio-source nodrag nopan nowheel"><strong>{doc?.relativePath || documentId}</strong><small>CURRENT</small>
    {source.error && <p role="alert">{say(source.error)}</p>}<textarea aria-label={L('Nội dung file nguồn', 'Source file content')} readOnly value={source.text} />
    <div className="row">{(['left', 'right'] as const).map((side, i) => <button key={side} onClick={() => { comparisonModel.changeSide(side, { ...comparison[side], documentId, revisionId: '' }); studioModel.open(i ? 'B' : 'A', undefined, false); }}>{L('Dùng làm', 'Use as')} {i ? 'B' : 'A'}</button>)}
      <button onClick={() => { setSettings({ tab: 'edit' }); void openDocument(documentId); }}>{L('Mở để sửa', 'Open to edit')}</button></div>
  </div>;
}
function EditorNode() {
  const { controls, move } = useContext(Context)!;
  const { L, comparison, comparisonModel: { ready, comparing, compare, generation }, setComparison, studioModel: studio, trialModel: trial } = useWorkspaceSession();
  return <><div className="studio-controls nodrag nopan">{controls}
    <div className="studio-control"><span>{L('Nguồn A', 'Source A')}</span><strong>{comparison.left.documentId ? L('File / revision', 'File / revision') : L('Văn bản dán', 'Pasted text')}</strong></div>
    <div className="studio-control"><span>{L('Nguồn B', 'Source B')}</span><strong>{comparison.right.documentId ? L('File / revision', 'File / revision') : L('Văn bản dán', 'Pasted text')}</strong></div>
    <div className="studio-control"><span>{L('Đối chiếu', 'Comparison')}</span><strong>A → B</strong></div>
    <div className="studio-control"><span>{L('Cấu hình phiên thử', 'Trial configuration')}</span><button onClick={() => studio.open('config')}>{trial.config.name || L('Chọn cấu hình', 'Choose configuration')}</button></div>
    <div className="studio-control"><span>{L('Tình huống', 'Scenario')}</span><button onClick={() => studio.open('scenario')}>{trial.scenario.name || L('Chọn tình huống', 'Choose scenario')}</button></div>
    <div className="row"><button className="go" disabled={!ready || comparing} onClick={() => { studio.open('delta', undefined, false); void compare(); }}>{comparing ? L('Đang phân giải…', 'Comparing…') : L('Phân giải A/B', 'Compare A/B')}</button>
      <button disabled={!ready} onClick={() => { generation.current++; setComparison(c => ({ ...c, left: c.right, right: c.left, run: c.run + 1 })); }}>{L('Đổi A/B', 'Swap A/B')}</button>
      <button onClick={() => { studio.setReading('document'); move('reader', 'docked'); }}>{L('Sửa tài liệu', 'Edit document')}</button><button onClick={() => studio.open('trial')}>{L('Chuẩn bị phiên thử', 'Prepare trial')}</button></div>
    </div>{SURFACES.filter(id => studio.isOpen(id) && studio.placement[id] === 'embedded').map(surface => <div key={surface} className="studio-embedded"><Slot surface={surface} /></div>)}
  </>;
}
function StudioNodeView({ id, data, selected }: NodeProps<StudioNode>) {
  const { L, say, everything, studioModel } = useWorkspaceSession(), { close } = useContext(Context)!, update = useUpdateNodeInternals();
  const { lang, plugin } = useUi(), selectedPlugin = usePlugins().plugins.find(p => p.manifest.id === plugin && live(p, 'tab'));
  useEffect(() => { update(id); }, [studioModel.placement, studioModel.active, id, update]);
  const role = data.role, source = role === 'A' || role === 'B', fileId = role.startsWith('file:') ? role.slice(5) : '';
  const title = fileId ? everything.find(d => d.id === fileId)?.relativePath || L('File nguồn', 'Source file') : role === 'plug' && selectedPlugin ? textOf(selectedPlugin.manifest.contributes.tab!.title, lang) : say(NAMES[role as keyof typeof NAMES]);
  return <article className={`studio-node studio-node-${source ? id : fileId ? 'file' : role}`}>
    <NodeResizer isVisible={selected} minWidth={source || fileId ? 240 : 480} minHeight={180} />
    <div className="studio-grip"><span aria-hidden="true">⠿</span><h2>{title}</h2><small>{source || fileId ? 'SOURCE' : role.toUpperCase()}</small><button className="nodrag nopan node-close" aria-label={`${L('Đóng node', 'Close node')} ${title}`} onClick={() => close(role)}>×</button></div>
    <div className="studio-node-body nowheel">{source ? <SourceNode side={role === 'A' ? 'left' : 'right'} /> : fileId ? <FileNode documentId={fileId} /> : role === 'editor' ? <EditorNode /> : <Slot surface={role as Surface} />}</div>
    {source || fileId || role === 'config' || role === 'scenario' ? <Handle type="source" position={Position.Right} isConnectable={false} /> : role === 'editor' ? <><Handle id="A" type="target" position={Position.Left} style={{ top: 85 }} isConnectable={false} /><Handle id="B" type="target" position={Position.Left} style={{ top: 130 }} isConnectable={false} /><Handle type="source" position={Position.Right} isConnectable={false} /></> : <Handle type="target" position={Position.Left} isConnectable={false} />}
  </article>;
}
const nodeTypes = { studio: StudioNodeView };

export default function StudioCanvas({ children, controls, files, surfaces }: { children: React.ReactNode; controls: React.ReactNode; files: React.ReactNode; surfaces: Partial<Record<Surface, React.ReactNode>> }) {
  const { L, say, lang, adv, area, tab, files: showFiles, dirty, opened, everything, comparison, studioModel: studio, trialModel: trial } = useWorkspaceSession();
  const { hide, plugin } = useUi();
  const plugins = usePlugins().plugins.filter(p => live(p, 'tab'));
  const [flow, setFlow] = useState<ReactFlowInstance<StudioNode> | null>(null), flowElement = useRef<HTMLDivElement>(null);
  const [hosts] = useState(() => Object.fromEntries(SURFACES.map(id => [id, document.createElement('div')])) as Record<Surface, HTMLDivElement>);
  const [parking] = useState(() => document.createElement('div')), [positions] = useState(() => new Map<Surface, ScrollPosition[]>());
  const remember = (surface: Surface) => positions.set(surface, [...hosts[surface].querySelectorAll<HTMLElement>('*')].filter(element => element.scrollTop || element.scrollLeft).map(element => ({ element, top: element.scrollTop, left: element.scrollLeft })));
  const close = (id: CanvasItem) => { if (isSurface(id)) remember(id); studio.close(id); };
  const move = (surface: Surface, placement: Placement) => { remember(surface); studio.place(surface, placement); };
  const sources = { left: useSource(comparison.left), right: useSource(comparison.right) };
  const mounted = useRef(false), lastNavigation = useRef({ tab, plugin });
  useEffect(() => {
    const first = !mounted.current; mounted.current = true;
    if (first && (tab === 'home' || tab === 'edit')) return;
    if (!first && lastNavigation.current.tab === tab && lastNavigation.current.plugin === plugin) return;
    lastNavigation.current = { tab, plugin };
    const item = tab === 'edit' ? 'editor' : tab;
    studio.open(item);
  }, [tab, plugin]);
  useEffect(() => { if (opened) { if (!studio.isOpen('reader')) studio.place('reader', studio.placement.reader); studio.setReading('document'); } }, [opened?.document.id]);
  useEffect(() => {
    if (!flow || studio.fitted === studio.fitRequest) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => { if (!cancelled) void flow.fitView({ padding: .12, maxZoom: 1 }).then(() => { if (!cancelled) studio.setFitted(studio.fitRequest); }); }));
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [flow, studio.fitRequest, studio.fitted]);
  useEffect(() => {
    if (!flow || !studio.focusRequest) return;
    const { id } = studio.focusRequest;
    if (isSurface(id) && studio.placement[id] !== 'floating') { hosts[id].scrollIntoView?.({ block: 'nearest' }); return; }
    const frame = requestAnimationFrame(() => { void flow.fitView({ nodes: [{ id }], padding: .16, maxZoom: 1 }); });
    return () => cancelAnimationFrame(frame);
  }, [flow, studio.focusRequest]);
  const nodes = studio.nodes.map(node => ({ ...node, hidden: !studio.isOpen(node.id as CanvasItem) || isSurface(node.id) && studio.placement[node.id] !== 'floating' }));
  const edges = [
    ...(studio.isOpen('A') && studio.isOpen('editor') ? [{ id: 'A-editor', source: 'A', target: 'editor', targetHandle: 'A' }] : []),
    ...(studio.isOpen('B') && studio.isOpen('editor') ? [{ id: 'B-editor', source: 'B', target: 'editor', targetHandle: 'B' }] : []),
    ...(studio.isOpen('delta') && studio.placement.delta === 'floating' && studio.isOpen('editor') ? [{ id: 'editor-delta', source: 'editor', target: 'delta' }] : []),
    ...(['config', 'scenario', 'editor'] as const).filter(id => studio.isOpen(id) && (id === 'editor' || studio.placement[id] === 'floating') && studio.isOpen('trial') && studio.placement.trial === 'floating').map(source => ({ id: `${source}-trial`, source, target: 'trial' })),
  ];
  const docked = SURFACES.filter(id => studio.isOpen(id) && studio.placement[id] === 'docked');
  const select = (id: CanvasItem, targetTab?: Tab) => { studio.open(id); if (targetTab) setSettings({ tab: targetTab }); };
  function drag(event: React.DragEvent, id: CanvasItem, selectedPlugin?: string) { event.dataTransfer.setData(STUDIO_DRAG, JSON.stringify({ id, plugin: selectedPlugin })); event.dataTransfer.effectAllowed = 'copy'; }
  function positionAt(x: number, y: number): XYPosition {
    const element = flowElement.current!, rect = element.getBoundingClientRect(), scale = rect.width / element.offsetWidth;
    return flow!.screenToFlowPosition({ x: rect.left + (x - rect.left) / scale, y: rect.top + (y - rect.top) / scale });
  }
  function drop(event: React.DragEvent) {
    if (!flow) return;
    const file = event.dataTransfer.getData(FILE_DRAG);
    if (file && everything.some(d => d.id === file && !d.missing)) { event.preventDefault(); studio.open(`file:${file}`, positionAt(event.clientX, event.clientY), false); return; }
    try {
      const item = JSON.parse(event.dataTransfer.getData(STUDIO_DRAG));
      if (!['A', 'B', 'editor', ...SURFACES].includes(item.id)) return;
      if (item.id === 'plug' && !plugins.some(p => p.manifest.id === item.plugin)) return;
      event.preventDefault();
      const targetTab = TOOLS.find(tool => tool.id === item.id)?.tab || (item.id === 'plug' ? 'plug' : undefined);
      if (targetTab) {
        lastNavigation.current = { tab: targetTab, plugin: item.plugin || plugin };
        setSettings({ tab: targetTab, ...(item.plugin ? { plugin: item.plugin } : {}) });
      }
      if (isSurface(item.id)) remember(item.id);
      studio.open(item.id, positionAt(event.clientX, event.clientY), false);
    } catch { /* Other dragged text is not a canvas item. */ }
  }
  const reading = studio.reading === 'document' ? null : sources[studio.reading];
  return <Context.Provider value={{ hosts, parking, sources, positions, move, close, controls }}><section className="studio" aria-label={L('Xưởng tự do', 'Free canvas studio')}>
    <aside id="rail" inert={trial.loading} aria-label={L('Khay node và tài liệu', 'Node and document tray')}>
      <div className="tray-title"><strong>{L('Khối làm việc', 'Working nodes')}</strong><small>{L('Kéo vào canvas hoặc bấm để mở', 'Drag onto the canvas or click to open')}</small></div>
      <nav aria-label={L('Phần việc', 'Sections')}>{TOOLS.filter(item => !hide.includes(item.tab)).map(item => <button key={item.id} data-tab={item.tab} data-tray-item={item.id} draggable aria-label={say(item.name)} aria-current={tab === item.tab ? 'page' : undefined} onDragStart={e => drag(e, item.id)} onClick={() => select(item.id, item.tab)}><span aria-hidden="true">{item.icon}</span><strong>{say(item.name)}</strong><span className="tray-dot" data-open={studio.isOpen(item.id)} aria-hidden="true" /></button>)}
        {plugins.map(p => <button key={p.manifest.id} data-tab="plug" data-plugin={p.manifest.id} data-tray-item="plug" draggable aria-label={textOf(p.manifest.contributes.tab!.title, lang)} onDragStart={e => drag(e, 'plug', p.manifest.id)} onClick={() => { setSettings({ plugin: p.manifest.id }); select('plug', 'plug'); }}>◇ {textOf(p.manifest.contributes.tab!.title, lang)}</button>)}
      </nav>
      <details className="tray-parts" open><summary>{L('Chuẩn bị phiên thử', 'Prepare a trial')}</summary><div>{(['config', 'scenario', 'trial'] as const).map(id => <button key={id} data-tray-item={id} draggable onDragStart={e => drag(e, id)} onClick={() => select(id)}>{say(NAMES[id])}<span className="tray-dot" data-open={studio.isOpen(id)} /></button>)}</div></details>
      <details className="tray-parts" open><summary>{L('Nguồn và vùng đọc', 'Sources and reading surfaces')}</summary><div>{(['A', 'B', 'delta', 'reader'] as const).map(id => <button key={id} data-tray-item={id} draggable onDragStart={e => drag(e, id)} onClick={() => select(id)}>{say(NAMES[id])}</button>)}</div></details>
      <details className="tray-documents" open={showFiles || !opened}><summary onClick={e => { e.preventDefault(); setSettings({ files: !showFiles }); }}>{L('Tài liệu', 'Documents')}</summary>{files}</details>
      <div id="switches"><div role="group" aria-label="Ngôn ngữ / Language"><button lang="vi" aria-label="Tiếng Việt" aria-pressed={lang === 'vi'} onClick={() => setSettings({ lang: 'vi' })}>VI</button><button lang="en" aria-label="English" aria-pressed={lang === 'en'} onClick={() => setSettings({ lang: 'en' })}>EN</button></div>
        <div role="group" aria-label={L('Chế độ', 'Mode')}><button aria-pressed={!adv} onClick={() => setSettings({ adv: false })}>{L('Đơn giản', 'Simple')}</button><button aria-pressed={adv} onClick={() => setSettings({ adv: true })}>{L('Nâng cao', 'Advanced')}</button></div></div>
    </aside>
    <div className="studio-toolbar"><span className="studio-workspace-dot" /><strong id="area">{say(AREAS[area].name)}</strong><small>{L('Một workspace · cùng dữ liệu', 'One workspace · shared data')}</small><div className="studio-toolbar-actions"><button disabled={!trial.enabled} onClick={() => void trial.saveCanvas()}>{L('Lưu canvas', 'Save canvas')}</button><button onClick={() => setSettings({ files: !showFiles })}>{L('Tài liệu', 'Documents')}</button><button onClick={studio.arrange}>{L('Sắp xếp lại canvas', 'Reset canvas layout')}</button><button onClick={() => void flow?.fitView({ padding: .12, maxZoom: 1 })}>{L('Vừa khung', 'Fit canvas')}</button></div></div>
    <div className={`studio-work ${docked.length ? 'studio-has-dock' : ''}`} inert={trial.loading}>
      <div className="studio-flow" ref={flowElement} onDragOver={e => { if (e.dataTransfer.types.some(t => t === STUDIO_DRAG || t === FILE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }} onDrop={drop}>
        <span className="studio-canvas-label">{L('NGUỒN ĐẦY ĐỦ → THAY ĐỔI → CÔNG VIỆC', 'COMPLETE SOURCES → CHANGES → WORK')}</span>
        <ReactFlowProvider><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={studio.onNodesChange} onInit={setFlow} viewport={studio.viewport} onViewportChange={studio.setViewport} minZoom={.2} maxZoom={1.6} nodesConnectable={false} edgesReconnectable={false} deleteKeyCode={null} onlyRenderVisibleElements={false} colorMode="system" aria-label={L('Canvas tài liệu', 'Document canvas')}><Background gap={20} /><Controls showInteractive={false} /></ReactFlow></ReactFlowProvider>
      </div>
      {!!docked.length && <aside className="studio-dock" aria-label={L('Vùng gắn cạnh', 'Docked surfaces')}>{docked.map(surface => <Slot key={surface} surface={surface} />)}</aside>}
    </div>
    <footer className="studio-status"><span>● {L('Cục bộ', 'Local')} · {trial.loading ? L('Đang đọc canvas…', 'Reading canvas…') : trial.error || trial.notice ? say(trial.error || trial.notice) : L('Kéo tiêu đề khối để bố trí', 'Drag node titles to arrange')}</span><span>{dirty ? L('Bản nháp được giữ trong phiên', 'Draft retained in session') : L('Cùng một nguồn dữ liệu', 'One shared data source')}</span></footer>
    {SURFACES.map(surface => createPortal(<div className="studio-surface nodrag nopan nowheel" data-testid={`${surface}-surface`}>
      <div className="studio-surface-head"><strong>{say(NAMES[surface])}</strong><PlacementButtons surface={surface} /><button className="node-close" aria-label={`${L('Đóng vùng', 'Close surface')} ${say(NAMES[surface])}`} onClick={() => close(surface)}>×</button></div>
      {surface === 'delta' ? <StudioDelta /> : surface === 'reader' ? <><div className="studio-reader-tabs" role="group" aria-label={L('Bản đang đọc', 'Reading source')}><button aria-pressed={studio.reading === 'document'} onClick={() => studio.setReading('document')}>{opened?.document.relativePath || L('Tài liệu', 'Document')}</button>{(['left', 'right'] as const).map((side, i) => <button key={side} aria-pressed={studio.reading === side} onClick={() => studio.setReading(side)}>{L('Bản đầy đủ', 'Complete source')} {i ? 'B' : 'A'}</button>)}</div>
        <div hidden={studio.reading !== 'document'} className="studio-reader-content">{children}</div>{reading && <div className="studio-full-source">{reading.error && <p role="alert">{say(reading.error)}</p>}<textarea aria-label={L('Nguồn đầy đủ đang đọc', 'Complete source being read')} readOnly value={reading.text} placeholder={reading.loading ? L('Đang đọc…', 'Reading…') : ''} /><small>{L('Nguồn so sánh chỉ đọc. Sửa bản dán tại node A/B; sửa file ở vùng tài liệu.', 'Comparison source is read only. Edit pasted text in node A/B; edit files in the document view.')}</small></div>}</>
        : <div className="studio-tool-content">{surface === 'config' ? <ConfigNode /> : surface === 'scenario' ? <ScenarioNode /> : surface === 'trial' ? <ManifestNode /> : surfaces[surface]}</div>}
    </div>, hosts[surface], surface))}
  </section></Context.Provider>;
}
