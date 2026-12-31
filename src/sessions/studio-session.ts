import { useState } from 'react';
import { applyNodeChanges } from '@xyflow/react';
import type { Node, NodeChange, Viewport } from '@xyflow/react';

export type Placement = 'embedded' | 'floating' | 'docked';
export type Surface = 'delta' | 'reader';
export type StudioNode = Node<{ role: string }>;
export function initialStudioNodes(): StudioNode[] {
  return [
    { id: 'A', position: { x: 30, y: 40 }, style: { width: 270 }, data: { role: 'left' } },
    { id: 'B', position: { x: 30, y: 490 }, style: { width: 270 }, data: { role: 'right' } },
    { id: 'editor', position: { x: 350, y: 40 }, style: { width: 680 }, data: { role: 'editor' } },
    { id: 'delta', position: { x: 1080, y: 40 }, style: { width: 650 }, data: { role: 'delta' } },
    { id: 'reader', position: { x: 1080, y: 470 }, style: { width: 900 }, data: { role: 'reader' } },
  ].map(node => ({ ...node, type: 'studio', dragHandle: '.studio-grip', deletable: false }));
}

/** Layout belongs to the session. Moving a view never owns or replaces its source. */
export function useStudioSession() {
  const [nodes, setNodes] = useState(initialStudioNodes);
  const [viewport, setViewport] = useState<Viewport>({ x: 15, y: 15, zoom: .8 });
  const [placement, setPlacement] = useState<Record<Surface, Placement>>({ delta: 'embedded', reader: 'docked' });
  const [reading, setReading] = useState<'document' | 'left' | 'right'>('document');
  const [fitRequest, setFitRequest] = useState(0), [fitted, setFitted] = useState(-1);
  const onNodesChange = (changes: NodeChange<StudioNode>[]) => setNodes(nodes => applyNodeChanges(changes.filter(c => c.type !== 'remove'), nodes));
  const place = (surface: Surface, value: Placement) => {
    if (placement[surface] === value) return;
    setPlacement(p => ({ ...p, [surface]: value })); setFitRequest(n => n + 1);
  };
  function arrange() { setNodes(initialStudioNodes()); setFitRequest(n => n + 1); }
  return { nodes, onNodesChange, viewport, setViewport, placement, place, reading, setReading, arrange, fitRequest, fitted, setFitted };
}
