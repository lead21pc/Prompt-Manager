import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Background, Controls, Handle, NodeResizer, Position, ReactFlow, ReactFlowProvider, useUpdateNodeInternals } from '@xyflow/react';
import type { NodeProps, ReactFlowInstance } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../studio.css';
import { api } from '../api';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { toMessage } from '../settings';
import type { ComparisonSide, SideName } from '../sessions/comparison-selection';
import type { Placement, StudioNode, Surface } from '../sessions/studio-session';
import { FILE_DRAG } from './FileTree';
import StudioDelta from './StudioDelta';

type Source = { text: string; error: string; loading: boolean };
type ScrollPosition = { element: HTMLElement; top: number; left: number };
type CanvasContext = {
  hosts: Record<Surface, HTMLDivElement>; sources: Record<SideName, Source>;
  positions: Map<Surface, ScrollPosition[]>; move: (surface: Surface, placement: Placement) => void;
  controls: React.ReactNode;
};
const Context = createContext<CanvasContext | null>(null);
function useSource(side: ComparisonSide): Source {
  const { everything, say } = useWorkspaceSession();
  const current = everything.find(d => d.id === side.documentId)?.currentHash || '';
  const key = `${side.documentId}/${side.revisionId}/${current}`;
  const [loaded, setLoaded] = useState({ key: '', text: '', error: '', loading: true });
  useEffect(() => {
    if (!side.documentId) return;
    const abort = new AbortController();
    setLoaded({ key, text: '', error: '', loading: true });
    void api<{ content: string }>(side.revisionId ? `/revisions/${side.revisionId}` : `/documents/${side.documentId}`, undefined, undefined, abort.signal)
      .then(data => { if (!abort.signal.aborted) setLoaded({ key, text: data.content.replace(/\r\n/g, '\n'), error: '', loading: false }); })
      .catch(e => { if (!abort.signal.aborted) setLoaded({ key, text: '', error: say(toMessage(e)), loading: false }); });
    return () => abort.abort();
  }, [key]);
  return !side.documentId ? { text: side.text, error: '', loading: false } : loaded.key === key ? loaded : { text: '', error: '', loading: true };
}

function Slot({ surface }: { surface: Surface }) {
  const { hosts, positions } = useContext(Context)!;
  const attach = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    element.appendChild(hosts[surface]);
    const restore = () => { if (hosts[surface].parentElement === element) for (const p of positions.get(surface) || []) { p.element.scrollTop = p.top; p.element.scrollLeft = p.left; } };
    restore(); requestAnimationFrame(restore);
  }, [hosts, positions, surface]);
  return <div className="studio-slot" data-slot={surface} ref={attach} />;
}

function PlacementButtons({ surface }: { surface: Surface }) {
  const { L, studioModel: { placement } } = useWorkspaceSession(), { move } = useContext(Context)!;
  const choices: [Placement, string][] = [['embedded', L('Gắn vào Editor', 'Embed in Editor')], ['floating', L('Tách node', 'Detach node')], ['docked', L('Gắn cạnh', 'Dock beside canvas')]];
  return <div className="studio-placement nodrag nopan" role="group" aria-label={surface === 'delta' ? L('Bố trí thay đổi', 'Change layout') : L('Bố trí vùng đọc/sửa', 'Reader layout')}>
    {choices.map(([value, name]) => <button key={value} aria-pressed={placement[surface] === value} onClick={() => move(surface, value)}>{name}</button>)}
  </div>;
}

function SourceNode({ side }: { side: SideName }) {
  const { L, when, comparison, comparisonModel: model, everything, folder, studioModel } = useWorkspaceSession();
  const { sources, move } = useContext(Context)!;
  const value = comparison[side], name = side === 'left' ? 'A' : 'B', source = sources[side];
  const change = (patch: Partial<ComparisonSide>) => model.changeSide(side, { ...value, ...patch });
  return <div className="studio-source nodrag nopan nowheel" onDragOver={e => { if (e.dataTransfer.types.includes(FILE_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
    onDrop={e => { const id = e.dataTransfer.getData(FILE_DRAG); if (id && everything.some(d => d.id === id)) { e.preventDefault(); change({ documentId: id, revisionId: '' }); } }}>
    <label>{L('Tài liệu', 'Document')} {name}<select aria-label={`${L('Nguồn canvas', 'Canvas source')} ${name}`} value={value.documentId} onChange={e => change({ documentId: e.target.value, revisionId: '' })}>
      <option value="">{L('Văn bản dán', 'Pasted text')}</option>
      {everything.map(d => <option key={d.id} value={d.id}>{d.relativePath} · {folder(d.workspaceId)}{d.missing ? L(' (mất file)', ' (missing file)') : ''}</option>)}
    </select></label>
    {value.documentId && <select aria-label={`${L('Revision canvas', 'Canvas revision')} ${name}`} value={value.revisionId} onChange={e => change({ revisionId: e.target.value })}>
      <option value="">{L('CURRENT · file trên đĩa', 'CURRENT · file on disk')}</option>
      {(model.histories[value.documentId] || []).map(r => <option key={r.id} value={r.id}>{when(r.observedAt)} · {r.id.slice(0, 8)}</option>)}
    </select>}
    <textarea aria-label={`${L('Bản đầy đủ', 'Complete source')} ${name}`} readOnly={!!value.documentId} value={source.text} spellCheck={false}
      placeholder={source.loading ? L('Đang đọc…', 'Reading…') : L('Dán bản đầy đủ tại đây', 'Paste the complete source here')} onChange={e => change({ text: e.target.value })} />
    {source.error && <p role="alert">{source.error}</p>}
    <small>{source.text.length.toLocaleString()} {L('ký tự · bản đầy đủ', 'characters · complete source')}</small>
    <button onClick={() => { studioModel.setReading(side); move('reader', 'docked'); }}>{L(`Mở bản ${name} đầy đủ`, `Read complete ${name}`)}</button>
  </div>;
}

function EditorNode() {
  const { controls, move } = useContext(Context)!;
  const { L, comparison, comparisonModel: { ready, comparing, compare, generation }, setComparison, studioModel: { placement, setReading } } = useWorkspaceSession();
  return <>
    <div className="studio-controls nodrag nopan">
      {controls}
      <div className="studio-control"><span>{L('Nguồn A', 'Source A')}</span><strong>{comparison.left.documentId ? L('File / revision', 'File / revision') : L('Văn bản dán', 'Pasted text')}</strong></div>
      <div className="studio-control"><span>{L('Nguồn B', 'Source B')}</span><strong>{comparison.right.documentId ? L('File / revision', 'File / revision') : L('Văn bản dán', 'Pasted text')}</strong></div>
      <div className="studio-control"><span>{L('Đối chiếu', 'Comparison')}</span><strong>A → B</strong></div>
      <div className="row"><button className="go" disabled={!ready || comparing} onClick={() => void compare()}>{comparing ? L('Đang phân giải…', 'Comparing…') : L('Phân giải A/B', 'Compare A/B')}</button>
        <button disabled={!ready} onClick={() => { generation.current++; setComparison(c => ({ ...c, left: c.right, right: c.left, run: c.run + 1 })); }}>{L('Đổi A/B', 'Swap A/B')}</button>
        <button onClick={() => { setReading('document'); move('reader', 'docked'); }}>{L('Sửa tài liệu', 'Edit document')}</button></div>
    </div>
    {(['delta', 'reader'] as const).map(surface => <React.Fragment key={surface}>
      {placement[surface] === 'embedded' && <div className="studio-embedded"><Slot surface={surface} /></div>}
    </React.Fragment>)}
  </>;
}

function StudioNodeView({ id, data, selected }: NodeProps<StudioNode>) {
  const { L, studioModel: { placement } } = useWorkspaceSession(), update = useUpdateNodeInternals();
  useEffect(() => { update(id); }, [placement, id, update]);
  const source = data.role === 'left' || data.role === 'right';
  const title = source ? `${L('Bản', 'Source')} ${id} · ${id === 'A' ? L('nền', 'baseline') : L('đề xuất', 'proposal')}` : id === 'editor' ? L('Editor chính', 'Main Editor') : id === 'delta' ? L('Thay đổi', 'Changes') : L('Đọc / sửa', 'Read / edit');
  return <article className={`studio-node studio-node-${id}`}>
    <NodeResizer isVisible={selected} minWidth={source ? 240 : 480} minHeight={180} />
    <div className="studio-grip"><span aria-hidden="true">⠿</span><strong>{title}</strong><small>{source ? 'SOURCE' : id.toUpperCase()}</small></div>
    {source ? <><SourceNode side={data.role as SideName} /><Handle type="source" position={Position.Right} isConnectable={false} /></>
      : id === 'editor' ? <><Handle id="A" type="target" position={Position.Left} style={{ top: 85 }} isConnectable={false} /><Handle id="B" type="target" position={Position.Left} style={{ top: 130 }} isConnectable={false} /><EditorNode /><Handle type="source" position={Position.Right} isConnectable={false} /></>
      : <><Handle type="target" position={Position.Left} isConnectable={false} /><Slot surface={id as Surface} /></>}
  </article>;
}
const nodeTypes = { studio: StudioNodeView };

export default function StudioCanvas({ children, controls }: { children: React.ReactNode; controls: React.ReactNode }) {
  const { L, studioModel: studio, comparison, opened, tab } = useWorkspaceSession();
  const [flow, setFlow] = useState<ReactFlowInstance<StudioNode> | null>(null);
  useEffect(() => {
    if (!flow || tab !== 'edit' || studio.fitted === studio.fitRequest) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!cancelled) void flow.fitView({ padding: .12, maxZoom: .85 }).then(() => { if (!cancelled) studio.setFitted(studio.fitRequest); });
    }));
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [flow, tab, studio.fitRequest, studio.fitted]);
  const sources = { left: useSource(comparison.left), right: useSource(comparison.right) };
  // Each portal keeps the same DOM host through all placements, including selection and scroll.
  const [hosts] = useState(() => ({ delta: document.createElement('div'), reader: document.createElement('div') }));
  const [positions] = useState(() => new Map<Surface, ScrollPosition[]>());
  const move = (surface: Surface, placement: Placement) => {
    positions.set(surface, [...hosts[surface].querySelectorAll<HTMLElement>('*')].filter(element => element.scrollTop || element.scrollLeft).map(element => ({ element, top: element.scrollTop, left: element.scrollLeft })));
    studio.place(surface, placement);
  };
  const nodes = studio.nodes.map(node => ({ ...node, hidden: (node.id === 'delta' || node.id === 'reader') && studio.placement[node.id] !== 'floating' }));
  const edges = [
    { id: 'A-editor', source: 'A', target: 'editor', targetHandle: 'A' }, { id: 'B-editor', source: 'B', target: 'editor', targetHandle: 'B' },
    ...(studio.placement.delta === 'floating' ? [{ id: 'editor-delta', source: 'editor', target: 'delta' }] : []),
  ];
  const reading = studio.reading === 'document' ? null : sources[studio.reading];
  const docked = Object.values(studio.placement).includes('docked');
  return <Context.Provider value={{ hosts, sources, positions, move, controls }}><section className="studio" aria-label={L('Xưởng tự do', 'Free canvas studio')}>
    <div className="studio-toolbar"><strong>{L('Xưởng tự do', 'Free canvas studio')}</strong><small>{L('Kéo tiêu đề node để bố trí · kéo nền để di chuyển', 'Drag node titles to arrange · drag background to pan')}</small>
      <button onClick={studio.arrange}>{L('Sắp xếp lại canvas', 'Reset canvas layout')}</button></div>
    <div className={`studio-work ${docked ? 'studio-has-dock' : ''}`}>
      <div className="studio-flow"><ReactFlowProvider><ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodesChange={studio.onNodesChange} onInit={setFlow}
        viewport={studio.viewport} onViewportChange={studio.setViewport} minZoom={.25} maxZoom={1.5} nodesConnectable={false} edgesReconnectable={false}
        deleteKeyCode={null} onlyRenderVisibleElements={false} colorMode="system" aria-label={L('Canvas tài liệu', 'Document canvas')}>
        <Background gap={22} /><Controls showInteractive={false} />
      </ReactFlow></ReactFlowProvider></div>
      {docked && <aside className="studio-dock" aria-label={L('Vùng gắn cạnh', 'Docked surfaces')}>{(['delta', 'reader'] as const).filter(s => studio.placement[s] === 'docked').map(surface => <Slot key={surface} surface={surface} />)}</aside>}
    </div>
    <div className="studio-surface-controls"><span>Δ</span><PlacementButtons surface="delta" /><span>{L('Đọc/sửa', 'Read/edit')}</span><PlacementButtons surface="reader" /></div>
    {createPortal(<div className="studio-surface nodrag nopan nowheel" data-testid="delta-surface"><div className="studio-surface-head"><strong>{L('Nội dung thay đổi', 'Changed content')}</strong><PlacementButtons surface="delta" /></div><StudioDelta /></div>, hosts.delta)}
    {createPortal(<div className="studio-surface nodrag nopan nowheel" data-testid="reader-surface"><div className="studio-surface-head"><strong>{L('Đọc / sửa', 'Read / edit')}</strong><PlacementButtons surface="reader" /></div>
      <div className="studio-reader-tabs" role="group" aria-label={L('Bản đang đọc', 'Reading source')}>
        <button aria-pressed={studio.reading === 'document'} onClick={() => studio.setReading('document')}>{opened?.document.relativePath || L('Tài liệu', 'Document')}</button>
        {(['left', 'right'] as const).map((side, i) => <button key={side} aria-pressed={studio.reading === side} onClick={() => studio.setReading(side)}>{L('Bản đầy đủ', 'Complete source')} {i ? 'B' : 'A'}</button>)}
      </div>
      <div hidden={studio.reading !== 'document'}>{children}</div>
      {reading && <div className="studio-full-source">{reading.error && <p role="alert">{reading.error}</p>}<textarea aria-label={L('Nguồn đầy đủ đang đọc', 'Complete source being read')} readOnly value={reading.text} placeholder={reading.loading ? L('Đang đọc…', 'Reading…') : ''} /><small>{L('Nguồn so sánh chỉ đọc. Sửa bản dán tại node A/B; sửa file ở vùng tài liệu.', 'Comparison source is read only. Edit pasted text in node A/B; edit files in the document view.')}</small></div>}
    </div>, hosts.reader)}
  </section></Context.Provider>;
}
