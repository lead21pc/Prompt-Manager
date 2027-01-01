import type { ComparisonSelection, ComparisonSide } from './sessions/comparison-selection';
import { emptyComparison } from './sessions/comparison-selection';
import type { CanvasSnapshot, TrialConfigInput, TrialScenarioInput } from './trial-types';

export const MODULES = [
  'source',
  'editor',
  'reader',
  'diff',
  'delta',
  'delta-a',
  'delta-b',
  'audit',
  'ver',
  'config',
  'scenario',
  'trial',
  'home',
  'log',
  'lib',
  'set',
  'plug',
] as const;
export type ModuleKind = (typeof MODULES)[number];
export type PortType = 'source' | 'comparison' | 'selection' | 'config' | 'scenario';
export type GraphParams = {
  label?: string;
  source?: ComparisonSide;
  selection?: ComparisonSelection;
  documentId?: string;
  workspaceId?: string;
  recordId?: string;
  baseRevision?: number;
  configId?: string;
  scenarioId?: string;
  manifestId?: string;
  name?: string;
  versionId?: string;
  area?: 'ci' | 'prompt' | 'agents';
  form?: TrialConfigInput | TrialScenarioInput;
  dirty?: boolean;
  expanded?: boolean;
  split?: number;
};
export type GraphNode = {
  id: string;
  role: ModuleKind;
  position: { x: number; y: number };
  width: number;
  height?: number;
  zIndex?: number;
  visible: boolean;
  placement: 'floating' | 'docked';
  params: GraphParams;
};
export type GraphEdge = { id: string; source: string; sourceHandle: string; target: string; targetHandle: string };
export type GraphSnapshot = {
  version: 2;
  nodes: GraphNode[];
  edges: GraphEdge[];
  viewport: { x: number; y: number; zoom: number };
};
export type Port = { id: string; type: PortType; label: string };
export function portName(port: Port, language: 'vi' | 'en') {
  const name = port.label.split(' / ')[language === 'en' ? 1 : 0] || port.label;
  return ['A', 'B'].includes(port.id) ? `${port.id} · ${name.replace(/^[AB]\s*·\s*/, '')}` : name;
}
/** Closest free rectangle with a small impact zone; existing rectangles never move. */
export function freeNodePosition(
  node: { x: number; y: number; width: number; height: number },
  others: { x: number; y: number; width: number; height: number }[],
  gap = 24,
) {
  const overlapX = (x: number, b: typeof node) => x < b.x + b.width + gap && x + node.width + gap > b.x;
  const xs = [...new Set([node.x, ...others.flatMap(b => [b.x + b.width + gap, b.x - node.width - gap])])].filter(
    x => Math.abs(x) <= 1000000,
  );
  let best = { x: node.x, y: node.y },
    distance = Infinity;
  for (const x of xs) {
    if ((x - node.x) ** 2 > distance) continue;
    const intervals = others
      .filter(b => overlapX(x, b))
      .map(b => [b.y - node.height - gap, b.y + b.height + gap])
      .sort((a, b) => a[0] - b[0]);
    const merged: number[][] = [];
    for (const interval of intervals) {
      const last = merged.at(-1);
      if (last && interval[0] < last[1]) last[1] = Math.max(last[1], interval[1]);
      else merged.push([...interval]);
    }
    const containing = merged.find(([low, high]) => node.y > low && node.y < high);
    const ys = containing ? containing.filter(y => Math.abs(y) <= 1000000) : [node.y];
    for (const y of ys) {
      const d = (x - node.x) ** 2 + (y - node.y) ** 2;
      if (d < distance) {
        distance = d;
        best = { x, y };
      }
    }
  }
  return best;
}
const source: Port = { id: 'source', type: 'source', label: 'Văn bản / Text' };
export function ports(role: ModuleKind): { inputs: Port[]; outputs: Port[] } {
  switch (role) {
    case 'source':
      return { inputs: [], outputs: [source] };
    case 'editor':
    case 'reader':
      return {
        inputs: [source],
        outputs: [
          source,
          { id: 'saved', type: 'source', label: 'File trên đĩa / File on disk' },
          { id: 'selection', type: 'selection', label: 'Vùng chọn / Selection' },
        ],
      };
    case 'diff':
      return {
        inputs: [
          { ...source, id: 'A', label: 'A · đầy đủ / complete' },
          { ...source, id: 'B', label: 'B · đầy đủ / complete' },
        ],
        outputs: [
          { id: 'result', type: 'comparison', label: 'So sánh / Comparison' },
          { ...source, id: 'A', label: 'A · đầy đủ / complete' },
          { ...source, id: 'B', label: 'B · đầy đủ / complete' },
        ],
      };
    case 'delta':
    case 'delta-a':
    case 'delta-b':
      return { inputs: [{ id: 'result', type: 'comparison', label: 'So sánh / Comparison' }], outputs: [] };
    case 'audit':
      return {
        inputs: [
          source,
          { id: 'selection', type: 'selection', label: 'Vùng chọn / Selection' },
          { id: 'result', type: 'comparison', label: 'So sánh / Comparison' },
        ],
        outputs: [],
      };
    case 'ver':
      return {
        inputs: [{ ...source, label: 'File hoặc revision / File or revision' }],
        outputs: [
          { ...source, label: 'Revision đã chọn / Selected revision' },
          { id: 'selection', type: 'selection', label: 'Vùng chọn / Selection' },
        ],
      };
    case 'config':
      return { inputs: [], outputs: [{ id: 'config', type: 'config', label: 'Cấu hình / Configuration' }] };
    case 'scenario':
      return { inputs: [], outputs: [{ id: 'scenario', type: 'scenario', label: 'Tình huống / Scenario' }] };
    case 'trial':
      return {
        inputs: [
          { ...source, id: 'A', label: 'A · đầy đủ / complete' },
          { ...source, id: 'B', label: 'B · đầy đủ / complete' },
          { id: 'config', type: 'config', label: 'Cấu hình / Configuration' },
          { id: 'scenario', type: 'scenario', label: 'Tình huống / Scenario' },
        ],
        outputs: [],
      };
    default:
      return { inputs: [], outputs: [] };
  }
}
export const emptySource = (): ComparisonSide => ({ documentId: '', revisionId: '', text: '' });
export function validConnection(
  nodes: Pick<GraphNode, 'id' | 'role'>[],
  edges: GraphEdge[],
  edge: Omit<GraphEdge, 'id'>,
  replacing?: string,
) {
  const from = nodes.find(n => n.id === edge.source),
    to = nodes.find(n => n.id === edge.target);
  if (!from || !to || from.id === to.id) return false;
  const out = ports(from.role).outputs.find(p => p.id === edge.sourceHandle),
    input = ports(to.role).inputs.find(p => p.id === edge.targetHandle);
  if (!out || !input || out.type !== input.type) return false;
  const rest = edges.filter(
    e => e.id !== replacing && !(e.target === edge.target && e.targetHandle === edge.targetHandle),
  );
  const visited = new Set<string>(),
    reaches = (id: string): boolean =>
      id === edge.source ||
      (!visited.has(id) && (visited.add(id), rest.filter(e => e.source === id).some(e => reaches(e.target))));
  return !reaches(edge.target);
}
export function newGraphNode(
  role: ModuleKind,
  id: string,
  position = { x: 100, y: 80 },
  params: GraphParams = {},
): GraphNode {
  return {
    id,
    role,
    position,
    width: ['source', 'config', 'scenario'].includes(role) ? 480 : role === 'diff' ? 400 : 720,
    visible: true,
    placement: 'floating',
    params,
  };
}
export function graphTemplate(
  name: 'compare' | 'quad' | 'write' | 'testing',
  id: (role: ModuleKind) => string,
  at = { x: 60, y: 60 },
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [],
    edges: GraphEdge[] = [];
  const add = (role: ModuleKind, x: number, y: number, params: GraphParams = {}) => {
    const n = newGraphNode(role, id(role), { x: at.x + x, y: at.y + y }, params);
    nodes.push(n);
    return n;
  };
  const link = (a: GraphNode, out: string, b: GraphNode, input: string) =>
    edges.push({
      id: `${a.id}:${out}>${b.id}:${input}`,
      source: a.id,
      sourceHandle: out,
      target: b.id,
      targetHandle: input,
    });
  if (name === 'write') {
    add('editor', 0, 0);
    return { nodes, edges };
  }
  const a = add('source', 0, 0, { label: 'A', source: emptySource() }),
    b = add('source', 520, 0, { label: 'B', source: emptySource() });
  if (name === 'testing') {
    const c = add('config', 0, 620),
      s = add('scenario', 520, 620),
      t = add('trial', 1080, 0);
    link(a, 'source', t, 'A');
    link(b, 'source', t, 'B');
    link(c, 'config', t, 'config');
    link(s, 'scenario', t, 'scenario');
  } else {
    const c = add('diff', 1080, 0);
    c.width = 400;
    link(a, 'source', c, 'A');
    link(b, 'source', c, 'B');
    if (name === 'quad') {
      const da = add('delta-a', 0, 620),
        db = add('delta-b', 520, 620);
      da.width = db.width = 480;
      link(c, 'result', da, 'result');
      link(c, 'result', db, 'result');
    } else {
      const d = add('delta', 0, 620);
      d.width = 1000;
      link(c, 'result', d, 'result');
    }
  }
  return { nodes, edges };
}
/** v1 remains readable. The server retains its original row before the first v2 save. */
export function migrateCanvas(old: CanvasSnapshot | GraphSnapshot): GraphSnapshot {
  if (old.version === 2) return old;
  const nodes = old.nodes.map(n =>
    newGraphNode(
      n.id === 'A' || n.id === 'B' || n.id.startsWith('file:')
        ? 'source'
        : n.id === 'editor'
          ? 'diff'
          : (n.id as ModuleKind),
      n.id,
      n.position,
    ),
  );
  for (const n of nodes) {
    const saved = old.nodes.find(s => s.id === n.id)!;
    n.width = saved.width;
    if (saved.height !== undefined) n.height = saved.height;
    if (saved.zIndex !== undefined) n.zIndex = saved.zIndex;
    n.visible = old.active.includes(n.id as any);
    n.placement = old.placement[n.id as keyof typeof old.placement] === 'docked' ? 'docked' : 'floating';
    if (n.id === 'A' || n.id === 'B')
      n.params = { label: n.id, source: old.comparison[n.id === 'A' ? 'left' : 'right'] };
    if (n.id.startsWith('file:')) n.params.source = { ...emptySource(), documentId: n.id.slice(5) };
    if (n.id === 'editor' || n.id === 'diff') n.params.selection = { ...old.comparison, run: 0 };
    if (n.id === 'config') n.params.recordId = old.configId;
    if (n.id === 'scenario') n.params.recordId = old.scenarioId;
    if (n.id === 'trial') n.params = { configId: old.configId, scenarioId: old.scenarioId, manifestId: old.manifestId };
    if (n.id === 'reader' && old.reading !== 'document') n.params.source = old.comparison[old.reading];
  }
  const edges: GraphEdge[] = [];
  const link = (source: string, sourceHandle: string, target: string, targetHandle: string) => {
    if (nodes.some(n => n.id === source) && nodes.some(n => n.id === target))
      edges.push({
        id: `${source}:${sourceHandle}>${target}:${targetHandle}`,
        source,
        sourceHandle,
        target,
        targetHandle,
      });
  };
  for (const target of ['editor', 'diff', 'trial']) {
    link('A', 'source', target, 'A');
    link('B', 'source', target, 'B');
  }
  link('editor', 'result', 'delta', 'result');
  link('config', 'config', 'trial', 'config');
  link('scenario', 'scenario', 'trial', 'scenario');
  return { version: 2, nodes, edges, viewport: old.viewport };
}

/** Accept only known bounded parameters; arbitrary UI objects or credentials never enter a snapshot. */
export function validateGraph(raw: any): GraphSnapshot {
  const fail = (): never => {
    throw new Error('Canvas graph không hợp lệ.');
  };
  const obj = (v: any) => (v && typeof v === 'object' && !Array.isArray(v) ? v : fail());
  const str = (v: any, max = 200) => (typeof v === 'string' && v.length <= max ? v : fail());
  const num = (v: any, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail();
  const side = (s: any): ComparisonSide => ({
    documentId: str(obj(s).documentId),
    revisionId: str(s.revisionId),
    text: str(s.text, 4 * 1024 * 1024),
  });
  obj(raw);
  if (
    raw.version !== 2 ||
    !Array.isArray(raw.nodes) ||
    raw.nodes.length > 500 ||
    !Array.isArray(raw.edges) ||
    raw.edges.length > 2000
  )
    fail();
  const nodes: GraphNode[] = raw.nodes.map((n: any) => {
    obj(n);
    if (
      !(MODULES as readonly string[]).includes(n.role) ||
      typeof n.visible !== 'boolean' ||
      !['floating', 'docked'].includes(n.placement)
    )
      fail();
    const p = obj(n.params),
      params: GraphParams = {};
    for (const k of [
      'label',
      'documentId',
      'workspaceId',
      'recordId',
      'configId',
      'scenarioId',
      'manifestId',
      'name',
      'versionId',
    ] as const)
      if (p[k] !== undefined) params[k] = str(p[k]);
    if (p.area !== undefined) {
      if (!['ci', 'prompt', 'agents'].includes(p.area)) fail();
      params.area = p.area;
    }
    if (p.baseRevision !== undefined) {
      if (!Number.isSafeInteger(p.baseRevision)) fail();
      params.baseRevision = num(p.baseRevision, 0, Number.MAX_SAFE_INTEGER);
    }
    if (p.dirty !== undefined) {
      if (typeof p.dirty !== 'boolean') fail();
      params.dirty = p.dirty;
    }
    if (p.expanded !== undefined) {
      if (typeof p.expanded !== 'boolean') fail();
      params.expanded = p.expanded;
    }
    if (p.split !== undefined) params.split = num(p.split, 150, 5000);
    if (p.source !== undefined) params.source = side(p.source);
    if (p.selection !== undefined) {
      const c = obj(p.selection);
      if (!Array.isArray(c.candidates) || c.candidates.length > 1000) fail();
      params.selection = {
        left: side(c.left),
        right: side(c.right),
        candidates: c.candidates.map((s: any) => str(s)),
        run: 0,
      };
    }
    if (p.form !== undefined) {
      const f = obj(p.form);
      if (n.role === 'config') {
        if (
          !['agents', 'ci', 'prompt'].includes(f.kind) ||
          !['cli', 'api', 'browser-external', 'browser-internal'].includes(f.route)
        )
          fail();
        params.form = {
          name: str(f.name),
          kind: f.kind,
          route: f.route,
          provider: str(f.provider),
          model: str(f.model, 300),
          effort: str(f.effort),
          target: str(f.target, 300),
          sampleWorkspaceId: str(f.sampleWorkspaceId),
        };
      } else if (n.role === 'scenario')
        params.form = { name: str(f.name), task: str(f.task, 200000), expected: str(f.expected, 200000) };
      else fail();
    }
    return {
      id: str(n.id),
      role: n.role,
      position: { x: num(n.position?.x, -1e6, 1e6), y: num(n.position?.y, -1e6, 1e6) },
      width: num(n.width, 200, 10000),
      ...(n.height === undefined ? {} : { height: num(n.height, 100, 10000) }),
      ...(n.zIndex === undefined ? {} : { zIndex: num(n.zIndex, 0, 1e6) }),
      visible: n.visible,
      placement: n.placement,
      params,
    };
  });
  if (nodes.some(n => !n.id || !/^[\w:.-]+$/.test(n.id)) || new Set(nodes.map(n => n.id)).size !== nodes.length) fail();
  const edges: GraphEdge[] = [];
  for (const e of raw.edges) {
    obj(e);
    const edge: GraphEdge = {
      id: str(e.id),
      source: str(e.source),
      sourceHandle: str(e.sourceHandle),
      target: str(e.target),
      targetHandle: str(e.targetHandle),
    };
    if (
      !edge.id ||
      edges.some(p => p.id === edge.id || (p.target === edge.target && p.targetHandle === edge.targetHandle)) ||
      !validConnection(nodes, edges, edge)
    )
      fail();
    edges.push(edge);
  }
  return {
    version: 2,
    nodes,
    edges,
    viewport: {
      x: num(raw.viewport?.x, -1e6, 1e6),
      y: num(raw.viewport?.y, -1e6, 1e6),
      zoom: num(raw.viewport?.zoom, 0.2, 1.6),
    },
  };
}
