import { useState } from 'react';
import { applyNodeChanges } from '@xyflow/react';
import type { Node, NodeChange, Viewport, XYPosition } from '@xyflow/react';

export type Placement = 'embedded' | 'floating' | 'docked';
export const SURFACES = ['delta', 'reader', 'home', 'diff', 'audit', 'log', 'ver', 'lib', 'set', 'plug'] as const;
export type Surface = typeof SURFACES[number];
export type CanvasItem = 'A' | 'B' | 'editor' | Surface | `file:${string}`;
export type StudioNode = Node<{ role: CanvasItem }>;
const widths: Record<Surface, number> = { delta: 650, reader: 880, home: 640, diff: 1120, audit: 1000, log: 1100, ver: 1100, lib: 880, set: 980, plug: 900 };
export const isSurface = (id: string): id is Surface => (SURFACES as readonly string[]).includes(id);
export function initialStudioNodes(): StudioNode[] {
  const base: { id: CanvasItem; x: number; y: number; width: number }[] = [
    { id: 'A', x: 40, y: 60, width: 270 }, { id: 'B', x: 40, y: 500, width: 270 },
    { id: 'editor', x: 370, y: 60, width: 660 },
    ...SURFACES.map((id, i) => ({ id, x: 1100 + i % 2 * 80, y: 60 + i * 60, width: widths[id] })),
  ];
  return base.map(({ id, x, y, width }) => ({ id, position: { x, y }, style: { width }, data: { role: id }, type: 'studio', dragHandle: '.studio-grip', deletable: false }));
}

/** Closing a node changes presentation only. Sources, buffers and runners keep their existing owners. */
export function useStudioSession() {
  const [nodes, setNodes] = useState(initialStudioNodes);
  const [active, setActive] = useState(() => new Set<CanvasItem>(['A', 'B', 'editor', 'delta']));
  const [viewport, setViewport] = useState<Viewport>({ x: 20, y: 20, zoom: .85 });
  const [placement, setPlacement] = useState<Record<Surface, Placement>>(() => Object.fromEntries(SURFACES.map(id => [id, id === 'delta' ? 'embedded' : id === 'reader' ? 'docked' : 'floating'])) as Record<Surface, Placement>);
  const [reading, setReading] = useState<'document' | 'left' | 'right'>('document');
  const [fitRequest, setFitRequest] = useState(0), [fitted, setFitted] = useState(-1);
  const [focusRequest, setFocusRequest] = useState<{ id: CanvasItem; serial: number } | null>(null);
  const isOpen = (id: CanvasItem) => active.has(id);
  const onNodesChange = (changes: NodeChange<StudioNode>[]) => setNodes(nodes => applyNodeChanges(changes.filter(c => c.type !== 'remove'), nodes));
  function open(id: CanvasItem, position?: XYPosition, focus = true) {
    setActive(previous => { const next = new Set(previous); next.add(id); return next; });
    if (position || focus) setNodes(previous => {
      const zIndex = Math.max(0, ...previous.map(n => n.zIndex || 0)) + 1;
      const next = previous.map(n => n.id === id ? { ...n, position: position || n.position, selected: true, zIndex } : { ...n, selected: false });
      return next.some(n => n.id === id) ? next : [...next, { id, position: position || { x: 100, y: 100 }, style: { width: 300 }, data: { role: id }, type: 'studio', dragHandle: '.studio-grip', deletable: false, selected: true, zIndex }];
    });
    if (position) {
      if (isSurface(id)) setPlacement(p => ({ ...p, [id]: 'floating' }));
    } else if (isSurface(id) && placement[id] === 'embedded') setActive(previous => new Set([...previous, 'editor']));
    if (focus) setFocusRequest(previous => ({ id, serial: (previous?.serial || 0) + 1 }));
  }
  function close(id: CanvasItem) { setActive(previous => { const next = new Set(previous); next.delete(id); return next; }); }
  function place(surface: Surface, value: Placement) {
    open(surface, undefined, false);
    if (value === 'embedded') setActive(previous => new Set([...previous, 'editor']));
    setPlacement(p => ({ ...p, [surface]: value })); setFitRequest(n => n + 1);
  }
  function arrange() {
    const defaults = initialStudioNodes();
    setNodes(previous => previous.map((node, i) => ({ ...node, position: defaults.find(n => n.id === node.id)?.position || { x: 1100 + i % 3 * 340, y: 80 + Math.floor(i / 3) * 400 } })));
    setFitRequest(n => n + 1);
  }
  return { nodes, onNodesChange, viewport, setViewport, active, isOpen, open, close, placement, place, reading, setReading, arrange, fitRequest, fitted, setFitted, focusRequest };
}
