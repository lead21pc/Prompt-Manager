import { useState } from 'react';
import { applyNodeChanges } from '@xyflow/react';
import type { Node, NodeChange, Connection, EdgeChange, Viewport, XYPosition } from '@xyflow/react';
import { emptySource, graphTemplate, migrateCanvas, newGraphNode, validConnection } from '../graph';
import type { GraphEdge, GraphNode, GraphParams, GraphSnapshot, ModuleKind } from '../graph';
import { SURFACES, isSurface } from '../trial-types';
import type { CanvasSnapshot, CanvasItem, Placement, Surface } from '../trial-types';
export { SURFACES, isSurface };
export type { CanvasItem, Surface, Placement };
export type StudioNode = Node<{ role: ModuleKind; params: GraphParams; placement: 'floating' | 'docked'; visible: boolean }>;
const toFlow = (n: GraphNode): StudioNode => ({ id: n.id, type: 'studio', position: n.position, style: { width: n.width, ...(n.height ? { height: n.height } : {}) }, zIndex: n.zIndex, data: { role: n.role, params: n.params, placement: n.placement, visible: n.visible }, dragHandle: '.studio-grip', deletable: false });
const stored = (n: StudioNode): GraphNode => ({ id: n.id, role: n.data.role, position: n.position, width: Number(n.style?.width) || 480, ...(n.style?.height ? { height: Number(n.style.height) } : {}), ...(n.zIndex === undefined ? {} : { zIndex: n.zIndex }), visible: n.data.visible, placement: n.data.placement, params: n.data.params });
export const initialStudioNodes = (): StudioNode[] => [];
/** Instances and typed connections belong to the board; closing a view keeps its session. */
export function useStudioSession() {
  const [nodes, setNodes] = useState<StudioNode[]>([]), [edges, setEdges] = useState<GraphEdge[]>([]);
  const [viewport, setViewport] = useState<Viewport>({ x: 20, y: 20, zoom: .85 });
  const [fitRequest, setFitRequest] = useState(0), [fitted, setFitted] = useState(0);
  const [fitNodes, setFitNodes] = useState<string[]>([]);
  const [focusRequest, setFocusRequest] = useState<{ id: string; serial: number } | null>(null);
  const [reading, setReading] = useState<'document' | 'left' | 'right'>('document');
  const [connectionError, setConnectionError] = useState(''), [selected, setSelected] = useState('');
  function select(id: string, raise = false) {
    if (id === selected && !raise) return;
    setSelected(id); setNodes(ns => { const zIndex = Math.max(0, ...ns.map(n => n.zIndex || 0)) + 1; return ns.map(n => n.id === id ? { ...n, zIndex, selected: true } : n.selected ? { ...n, selected: false } : n); });
  }
  function focus(id: string) { select(id, true); setFocusRequest(p => ({ id, serial: (p?.serial || 0) + 1 })); }
  function patch(id: string, params: Partial<GraphParams>) { setNodes(ns => ns.map(n => n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, ...params } } } : n)); }
  function resize(id: string, width: number) { setNodes(ns => ns.map(n => n.id === id ? { ...n, style: { ...n.style, width } } : n)); }
  const idFor = (role: ModuleKind, occupied = nodes.map(n => n.id)) => !occupied.includes(role) ? role : `${role}:${crypto.randomUUID()}`;
  function add(role: ModuleKind, position?: XYPosition, params: GraphParams = {}) {
    const id = idFor(role), n = newGraphNode(role, id, position || { x: 100 - viewport.x / viewport.zoom, y: 80 - viewport.y / viewport.zoom }, params);
    setNodes(ns => [...ns, toFlow(n)]); if (!position) focus(id); return id;
  }
  function open(id: string, position?: XYPosition, shouldFocus = true) {
    const existing = nodes.find(n => n.id === id) || nodes.find(n => n.data.role === id);
    if (!existing) {
      const role: ModuleKind = id === 'A' || id === 'B' || id.startsWith('file:') ? 'source' : id as ModuleKind;
      const n = newGraphNode(role, id, position, id.startsWith('file:') ? { source: { ...emptySource(), documentId: id.slice(5) } } : id === 'A' || id === 'B' ? { label: id, source: emptySource() } : {});
      setNodes(ns => ns.some(n => n.id === id) ? ns : [...ns, toFlow(n)]); if (shouldFocus) focus(id); return id;
    }
    setNodes(ns => ns.map(n => n.id === existing.id ? { ...n, position: position || n.position, data: { ...n.data, visible: true, ...(position ? { placement: 'floating' as const } : {}) } } : n));
    if (shouldFocus) focus(existing.id); return existing.id;
  }
  function close(id: string) { setNodes(ns => ns.map(n => n.id === id ? { ...n, data: { ...n.data, visible: false } } : n)); }
  function remove(id: string) { setNodes(ns => ns.filter(n => n.id !== id)); setEdges(es => es.filter(e => e.source !== id && e.target !== id)); }
  function place(id: string, value: Placement) { const actual = open(id, undefined, false); setNodes(ns => ns.map(n => n.id === actual ? { ...n, data: { ...n.data, placement: value === 'docked' ? 'docked' : 'floating' } } : n)); }
  function clearInput(target: string, port: string) {
    setNodes(ns => ns.map(n => {
      if (n.id !== target) return n;
      const p = n.data.params;
      const params = n.data.role === 'diff' && (port === 'A' || port === 'B') ? { ...p, selection: { ...(p.selection || { left: emptySource(), right: emptySource(), candidates: [], run: 0 }), [port === 'A' ? 'left' : 'right']: emptySource(), run: 0 } }
        : port === 'source' ? n.data.role === 'ver' ? { ...p, documentId: '' } : { ...p, documentId: '', source: emptySource() } : port === 'config' ? { ...p, configId: '' } : port === 'scenario' ? { ...p, scenarioId: '' } : p;
      return { ...n, data: { ...n.data, params } };
    }));
  }
  function connect(c: Connection | Omit<GraphEdge, 'id'>, replacing?: string) {
    const edge = { source: c.source, sourceHandle: c.sourceHandle || '', target: c.target, targetHandle: c.targetHandle || '' };
    if (!validConnection(nodes.map(stored), edges, edge, replacing)) { setConnectionError('Cổng không tương thích hoặc tạo vòng nối.'); return false; }
    const previous = edges.find(e => e.id === replacing); if (previous) clearInput(previous.target, previous.targetHandle); clearInput(edge.target, edge.targetHandle);
    setEdges(es => [...es.filter(e => e.id !== replacing && !(e.target === edge.target && e.targetHandle === edge.targetHandle)), { ...edge, id: crypto.randomUUID() }]); setConnectionError(''); return true;
  }
  function disconnect(target: string, input: string) { clearInput(target, input); setEdges(es => es.filter(e => e.target !== target || e.targetHandle !== input)); }
  function attach(source: string, sourceHandle: string, role: ModuleKind, targetHandle: string) {
    const linked = edges.find(e => e.source === source && e.sourceHandle === sourceHandle && e.targetHandle === targetHandle && nodes.some(n => n.id === e.target && n.data.role === role));
    if (linked) { open(linked.target); return; }
    const existing = nodes.find(n => n.data.role === role && n.data.visible && !edges.some(e => e.target === n.id && e.targetHandle === targetHandle)), target = existing?.id || idFor(role), made = existing || toFlow(newGraphNode(role, target));
    const all = existing ? nodes : [...nodes, made], edge = { id: crypto.randomUUID(), source, sourceHandle, target, targetHandle };
    if (!validConnection(all.map(stored), edges, edge)) return;
    if (!existing) setNodes(ns => [...ns, made]);
    setEdges(es => [...es, edge]); focus(target);
  }
  function template(name: Parameters<typeof graphTemplate>[0], position?: XYPosition) {
    const occupied = nodes.map(n => n.id), id = (role: ModuleKind) => { const next = idFor(role, occupied); occupied.push(next); return next; };
    const origin = position || { x: nodes.length ? Math.max(...nodes.map(n => n.position.x + (Number(n.style?.width) || 480))) + 100 : 60, y: 60 };
    const made = graphTemplate(name, id, origin); setNodes(ns => [...ns, ...made.nodes.map(toFlow)]); setEdges(es => [...es, ...made.edges]); setFitNodes(made.nodes.map(n => n.id)); setFitRequest(n => n + 1); return made.nodes.map(n => n.id);
  }
  function arrange() { setNodes(ns => ns.map((n, i) => ({ ...n, position: { x: 50 + i % 3 * 800, y: 50 + Math.floor(i / 3) * 650 } }))); setFitNodes([]); setFitRequest(n => n + 1); }
  function restore(snapshot: CanvasSnapshot | GraphSnapshot) { const graph = migrateCanvas(snapshot); setNodes(graph.nodes.map(toFlow)); setEdges(graph.edges); setViewport(graph.viewport); setFitted(fitRequest); setFocusRequest(null); setConnectionError(''); }
  function snapshot(): GraphSnapshot { return { version: 2, nodes: nodes.map(stored), edges, viewport }; }
  const placement = Object.fromEntries(SURFACES.map(role => [role, nodes.find(n => n.data.role === role)?.data.placement || 'floating'])) as Record<Surface, Placement>;
  const active = new Set(nodes.filter(n => n.data.visible).map(n => n.id));
  return { nodes, edges, viewport, setViewport, active, placement, isOpen: (id: string) => nodes.some(n => (n.id === id || n.data.role === id) && n.data.visible), open, add, close, remove, patch, resize, place, template, reading, setReading, arrange, restore, snapshot, focusRequest, fitRequest, fitNodes, fitted, setFitted, focus, select, selected, connectionError, connect, disconnect, attach,
    onNodesChange: (changes: NodeChange<StudioNode>[]) => setNodes(ns => applyNodeChanges(changes.filter(c => c.type !== 'remove'), ns)),
    onEdgesChange: (changes: EdgeChange[]) => { for (const e of edges) if (changes.some(c => c.type === 'remove' && c.id === e.id)) clearInput(e.target, e.targetHandle); setEdges(es => es.filter(e => !changes.some(c => c.type === 'remove' && c.id === e.id))); },
  };
}
