import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Background, Controls, Handle, NodeResizer, Position, ReactFlow, ReactFlowProvider } from '@xyflow/react';
import type { AriaLabelConfig, NodeProps, ReactFlowInstance, XYPosition, OnConnectEnd } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../studio.css';
import '../canvas-app.css';
import '../graph.css';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { AREAS, setSettings, useUi } from '../settings';
import type { Pair, Tab } from '../settings';
import type { StudioNode, Surface } from '../sessions/studio-session';
import { MODULES, ports, portName, emptySource, validConnection } from '../graph';
import type { ModuleKind, Port } from '../graph';
import { usePlugins } from '../plugin-host';
import { live, textOf } from '../plugin-types';
import { FILE_DRAG } from './FileTree';
import {
  ModuleRuntimeProvider,
  useModuleRuntime,
  useSourceContent,
  ComparisonModule,
  EditorModule,
  AuditModule,
} from './ModuleRuntime';
import TrialModule from './TrialModule';
import { api } from '../api';
import VersionModule from './VersionModule';
import ChangelogPanel from './ChangelogPanel';
import { Slot } from './module-slots';
import { keep, stored } from '../storage';
import NodeSources from './NodeSources';

export const STUDIO_DRAG = 'application/x-promptmanager-node';
const NAMES: Record<ModuleKind, Pair> = {
  source: ['Nguồn văn bản', 'Text source'],
  editor: ['Soạn', 'Write'],
  reader: ['Đọc / sửa', 'Read / edit'],
  diff: ['So sánh', 'Compare'],
  delta: ['Diff hai phía', 'Two-sided diff'],
  'delta-a': ['Diff A · phần bớt', 'Diff A · removed'],
  'delta-b': ['Diff B · phần thêm', 'Diff B · added'],
  audit: ['Kiểm tra', 'Audit'],
  ver: ['Phiên bản', 'Versions'],
  config: ['Cấu hình chạy', 'Run configuration'],
  scenario: ['Tình huống thử', 'Trial scenario'],
  trial: ['Testing · phiên thử', 'Testing · trial'],
  home: ['Workspace', 'Workspace'],
  log: ['Nhật ký', 'Changelog'],
  lib: ['Thư viện', 'Library'],
  set: ['Cài đặt', 'Settings'],
  plug: ['Plugin', 'Plugin'],
};
const CATALOG: ModuleKind[] = [
  'source',
  'editor',
  'reader',
  'diff',
  'delta',
  'delta-a',
  'delta-b',
  'audit',
  'ver',
  'trial',
  'config',
  'scenario',
];
const TEMPLATES = [
  ['write', 'Soạn văn bản', 'Write text'],
  ['compare', 'So sánh · hai phía', 'Compare · two sides'],
  ['quad', 'So sánh · 2×2', 'Compare · 2×2'],
  ['testing', 'Chuẩn bị phiên thử', 'Prepare a trial'],
] as const;
type Drawer = 'modules' | 'templates' | 'files' | 'home' | 'set' | 'lib' | 'log' | 'plug' | null;
type AddMenu = {
  screen: XYPosition;
  position: XYPosition;
  workspace: string;
  from?: { source: string; handle: string };
};
type AddChoice = {
  id: string;
  label: string;
  role?: ModuleKind;
  input?: string;
  template?: (typeof TEMPLATES)[number][0];
};
function QuickAdd({
  menu,
  choices,
  choose,
  close,
}: {
  menu: AddMenu;
  choices: AddChoice[];
  choose: (choice: AddChoice) => void;
  close: () => void;
}) {
  const { L } = useUi(),
    ref = useRef<HTMLDivElement>(null),
    [query, setQuery] = useState(''),
    [selected, setSelected] = useState(0);
  const matches = choices.filter(c => c.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  useLayoutEffect(() => {
    const el = ref.current!,
      box = el.getBoundingClientRect();
    el.style.left = `${Math.max(8, Math.min(menu.screen.x, innerWidth - box.width - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(menu.screen.y, innerHeight - box.height - 8))}px`;
  }, [menu, query]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [close]);
  useEffect(() => {
    ref.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <div
      ref={ref}
      className="canvas-quick-add nodrag nopan nowheel"
      role="dialog"
      aria-label={
        menu.from ? L('Tạo module đích', 'Create destination module') : L('Thêm tại con trỏ', 'Add at cursor')
      }
      style={{ left: menu.screen.x, top: menu.screen.y }}
      onKeyDown={e => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        } else if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
          e.preventDefault();
          setSelected(i =>
            matches.length ? (i + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length : 0,
          );
        } else if (e.key === 'Enter' && matches[selected]) {
          e.preventDefault();
          choose(matches[selected]);
        }
      }}
    >
      <strong>
        {menu.from
          ? L('Nối tới module mới', 'Connect to a new module')
          : L('Thêm module hoặc template', 'Add module or template')}
      </strong>
      <input
        autoFocus
        role="combobox"
        aria-label={L('Tìm module hoặc template', 'Find module or template')}
        aria-expanded="true"
        aria-controls="canvas-add-options"
        aria-activedescendant={matches[selected] ? `add-${matches[selected].id}` : undefined}
        value={query}
        onChange={e => {
          setQuery(e.target.value);
          setSelected(0);
        }}
      />
      <div id="canvas-add-options" role="listbox">
        {matches.map((choice, i) => (
          <button
            id={`add-${choice.id}`}
            key={choice.id}
            type="button"
            role="option"
            aria-selected={i === selected}
            onPointerMove={() => setSelected(i)}
            onClick={() => choose(choice)}
          >
            {choice.label}
          </button>
        ))}
        {!matches.length && (
          <p role="status">
            {L('Không có module tương thích với tìm kiếm này.', 'No compatible modules match this search.')}
          </p>
        )}
      </div>
      <small>{L('↑↓ chọn · Enter thêm · Esc hủy', '↑↓ select · Enter add · Esc cancel')}</small>
    </div>
  );
}
function WorkspaceDrawerResizer({ width, resize }: { width: number; resize: (width: number) => void }) {
  const { L } = useUi(),
    drag = useRef<{ pointer: number; x: number; width: number; scale: number } | null>(null);
  function dimensions(handle: HTMLElement) {
    const panel = handle.parentElement!,
      rect = panel.getBoundingClientRect(),
      scale = rect.width / panel.offsetWidth;
    const max = Math.min(880, document.documentElement.clientWidth / scale - 54);
    return { width: rect.width / scale, scale, min: Math.min(270, max), max };
  }
  function apply(handle: HTMLElement, width: number) {
    const { min, max } = dimensions(handle);
    resize(Math.max(min, Math.min(max, width)));
  }
  return (
    <div
      className="workspace-drawer-resizer"
      role="separator"
      aria-orientation="vertical"
      tabIndex={0}
      aria-label={L('Đổi chiều rộng bảng Workspace', 'Resize Workspace panel')}
      aria-valuemin={270}
      aria-valuemax={880}
      aria-valuenow={Math.round(width)}
      title={L(
        'Kéo mép phải để đổi chiều rộng · phím trái/phải khi đang chọn',
        'Drag the right edge to resize · left/right arrows when focused',
      )}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.preventDefault();
        const size = dimensions(e.currentTarget);
        drag.current = { pointer: e.pointerId, x: e.clientX, width: size.width, scale: size.scale };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (start?.pointer === e.pointerId) apply(e.currentTarget, start.width + (e.clientX - start.x) / start.scale);
      }}
      onPointerUp={e => {
        if (drag.current?.pointer === e.pointerId) {
          drag.current = null;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const { width, min, max } = dimensions(e.currentTarget),
          step = e.shiftKey ? 64 : 24;
        apply(
          e.currentTarget,
          e.key === 'Home' ? min : e.key === 'End' ? max : width + (e.key === 'ArrowLeft' ? -step : step),
        );
      }}
    />
  );
}
function Connector({ port, direction }: { port: Port; direction: 'source' | 'target' }) {
  const { lang } = useUi(),
    title = portName(port, lang);
  return (
    <div className={`module-port port-${port.type} port-${direction}`}>
      <Handle
        id={port.id}
        type={direction}
        position={direction === 'source' ? Position.Right : Position.Left}
        data-port={port.id}
        data-direction={direction}
      />
      <span>{title}</span>
    </div>
  );
}
function StudioNodeView({ id, data, selected }: NodeProps<StudioNode>) {
  const { say, L, studioModel: studio } = useWorkspaceSession(),
    title = `${say(NAMES[data.role])}${data.params.label ? ` · ${data.params.label}` : ''}`,
    p = ports(data.role);
  return (
    <article
      className={`studio-node studio-node-${data.role}`}
      data-module-kind={data.role}
      onPointerDownCapture={() => studio.select(id)}
    >
      <NodeResizer isVisible={selected} minWidth={data.role === 'source' ? 260 : 360} minHeight={180} />
      <div className="studio-grip">
        <span aria-hidden="true">⠿</span>
        <h2>{title}</h2>
        <small title={id}>{id.slice(0, 12)}</small>
        <button
          className="node-close nodrag nopan"
          aria-label={`${L('Đóng node', 'Close node')} ${title}`}
          onClick={() => studio.close(id)}
        >
          ×
        </button>
      </div>
      {!!(p.inputs.length || p.outputs.length) && (
        <div className="module-ports">
          <div>
            {p.inputs.map(port => (
              <Connector key={port.id} port={port} direction="target" />
            ))}
          </div>
          <div>
            {p.outputs.map(port => (
              <Connector key={port.id} port={port} direction="source" />
            ))}
          </div>
        </div>
      )}
      <NodeSources nodeId={id} />
      <div className="studio-node-body nowheel">
        <Slot id={id} />
      </div>
    </article>
  );
}
const nodeTypes = { studio: StudioNodeView };
function InputConnections({ node }: { node: StudioNode }) {
  const { root } = useModuleRuntime(),
    { studioModel: studio, L, say } = root,
    inputs = ports(node.data.role).inputs;
  return inputs.length ? (
    <details className="module-connections">
      <summary>{L('Đầu vào và dây nối', 'Inputs and connections')}</summary>
      {inputs.map(port => {
        const edge = studio.edges.find(e => e.target === node.id && e.targetHandle === port.id);
        return (
          <label key={port.id}>
            {portName(port, root.lang)}
            <select
              aria-label={`${L('Đầu vào', 'Input')} ${port.id}`}
              value={edge ? `${edge.source}::${edge.sourceHandle}` : ''}
              onChange={e => {
                if (!e.target.value) {
                  studio.disconnect(node.id, port.id);
                  return;
                }
                const at = e.target.value.lastIndexOf('::');
                studio.connect({
                  source: e.target.value.slice(0, at),
                  sourceHandle: e.target.value.slice(at + 2),
                  target: node.id,
                  targetHandle: port.id,
                });
              }}
            >
              <option value="">
                {L('Chưa nối · dùng giá trị tại module nếu có', 'Unconnected · use local input if provided')}
              </option>
              {studio.nodes
                .filter(n => n.id !== node.id)
                .flatMap(n =>
                  ports(n.data.role)
                    .outputs.filter(p => p.type === port.type)
                    .map(p => (
                      <option key={`${n.id}::${p.id}`} value={`${n.id}::${p.id}`}>
                        {say(NAMES[n.data.role])} {n.data.params.label || n.id.slice(-6)} · {portName(p, root.lang)}
                      </option>
                    )),
                )}
            </select>
          </label>
        );
      })}
    </details>
  ) : null;
}
function SourceModule({ node }: { node: StudioNode }) {
  const { root } = useModuleRuntime(),
    { L, studioModel: studio, everything } = root,
    side = node.data.params.source || emptySource(),
    content = useSourceContent(side);
  const [revisions, setRevisions] = useState<{ id: string; observedAt: string }[]>([]);
  useEffect(() => {
    let active = true;
    setRevisions([]);
    if (side.documentId)
      void api<typeof revisions>(`/documents/${side.documentId}/revisions`).then(
        data => {
          if (active) setRevisions(data);
        },
        () => {},
      );
    return () => {
      active = false;
    };
  }, [side.documentId, content.hash]);
  const patch = (value: Partial<typeof side>) => studio.patch(node.id, { source: { ...side, ...value } });
  const suffix = node.data.params.label || node.id.slice(-6);
  return (
    <div className="studio-source module-source">
      <label>
        {L('Nguồn', 'Source')} {suffix}
        <select
          aria-label={`${L('Nguồn canvas', 'Canvas source')} ${suffix}`}
          value={side.documentId}
          onChange={e => patch({ documentId: e.target.value, revisionId: '' })}
        >
          <option value="">{L('Văn bản dán', 'Pasted text')}</option>
          {everything.map(d => (
            <option key={d.id} value={d.id}>
              {d.relativePath} · {root.folder(d.workspaceId)}
              {d.missing ? L(' (mất file)', ' (missing)') : ''}
            </option>
          ))}
        </select>
      </label>
      {side.documentId && (
        <select
          aria-label={`${L('Revision canvas', 'Canvas revision')} ${suffix}`}
          value={side.revisionId}
          onChange={e => patch({ revisionId: e.target.value })}
        >
          <option value="">CURRENT</option>
          {revisions.map(rev => (
            <option key={rev.id} value={rev.id}>
              {root.when(rev.observedAt)} · {rev.id.slice(0, 8)}
            </option>
          ))}
        </select>
      )}
      <textarea
        aria-label={`${L('Bản đầy đủ', 'Complete source')} ${suffix}`}
        spellCheck={false}
        readOnly={!!side.documentId}
        value={side.documentId ? content.content : side.text}
        onChange={e => patch({ text: e.target.value })}
      />
      {content.error && <p role="alert">{root.say(content.error)}</p>}
      <small>
        {content.content.length} {L('ký tự · bản đầy đủ', 'characters · complete source')}
      </small>
      <button
        onClick={() =>
          studio.add('editor', undefined, { source: side, documentId: side.revisionId ? '' : side.documentId })
        }
      >
        {L('Mở panel soạn từ nguồn', 'Open a Write panel from source')}
      </button>
    </div>
  );
}
function DeltaModule({ node }: { node: StudioNode }) {
  const { root, input } = useModuleRuntime(),
    v = input(node.id, 'result'),
    result = v?.type === 'comparison' ? v.result : null,
    { L } = root;
  const sides =
    node.data.role === 'delta-a'
      ? (['old'] as const)
      : node.data.role === 'delta-b'
        ? (['new'] as const)
        : (['old', 'new'] as const);
  return (
    <section
      className={`studio-delta ${sides.length === 1 ? 'single-delta' : ''}`}
      aria-label={L('Nội dung thay đổi', 'Changed content')}
    >
      <div className="studio-delta-head">
        {sides.map(side => (
          <strong key={side}>
            {side === 'old' ? '− A' : '+ B'} · {side === 'old' ? L('Phần bớt', 'Removed') : L('Phần thêm', 'Added')}
          </strong>
        ))}
      </div>
      {!result ? (
        <p className="pad">
          {L(
            'Nối kết quả từ một module So sánh đã phân giải A/B.',
            'Connect the result of a Compare module with resolved A/B inputs.',
          )}
        </p>
      ) : !result.facts.length ? (
        <p>{L('Không có thay đổi.', 'No changes.')}</p>
      ) : (
        result.facts.map((fact, i) => (
          <div key={fact.id} className="studio-delta-group" data-testid="delta-group" data-fact={fact.id}>
            {sides.map(side => {
              const rows = result.rows.filter(row => row.factId === fact.id && row.type !== 'unchanged'),
                text = rows.map(row => (side === 'old' ? row.oldText : row.newText)).filter(t => t !== undefined),
                range = side === 'old' ? fact.oldRange : fact.newRange;
              return (
                <div key={side} data-side={side}>
                  <small>
                    {i + 1} · {side === 'old' ? 'A' : 'B'} · {range ? `${range.start}–${range.end}` : '—'}
                  </small>
                  <pre>{text.length ? text.join('\n') : '—'}</pre>
                </div>
              );
            })}
          </div>
        ))
      )}
      <small>
        {L(
          'Chỉ hiển thị thay đổi. Đầu vào Testing vẫn là bản đầy đủ.',
          'Shows changes only. Testing still receives complete sources.',
        )}
      </small>
    </section>
  );
}
export function ModuleView({
  node,
  surfaces = {},
}: {
  node: StudioNode;
  surfaces?: Partial<Record<Surface, React.ReactNode>>;
}) {
  const runtime = useModuleRuntime(),
    { root } = runtime,
    role = node.data.role;
  const source =
      runtime.output(node.id, role === 'diff' ? 'A' : ['reader', 'editor'].includes(role) ? 'saved' : 'source') ||
      runtime.output(node.id, 'source'),
    right = role === 'diff' ? runtime.output(node.id, 'B') : undefined;
  const activate = () => {
    root.studioModel.select(node.id);
    const tab = role === 'editor' || role === 'reader' ? 'edit' : role;
    if (['edit', 'diff', 'audit', 'ver'].includes(tab) && root.tab !== tab) setSettings({ tab: tab as Tab });
  };
  return (
    <div
      data-node-instance={node.id}
      data-testid={`${role}-surface`}
      className="studio-surface nodrag nopan nowheel"
      onFocusCapture={activate}
    >
      <div className="studio-surface-head">
        <strong>{root.say(NAMES[role])}</strong>
        <div className="studio-placement">
          <button
            aria-pressed={node.data.placement === 'floating'}
            onClick={() => root.studioModel.place(node.id, 'floating')}
          >
            {root.L('Tách node', 'Float node')}
          </button>
          <button
            aria-pressed={node.data.placement === 'docked'}
            onClick={() => root.studioModel.place(node.id, 'docked')}
          >
            {root.L('Gắn cạnh', 'Dock beside canvas')}
          </button>
        </div>
        <button
          className="node-close"
          aria-label={`${root.L('Đóng vùng', 'Close surface')} ${root.say(NAMES[role])}`}
          onClick={() => root.studioModel.close(node.id)}
        >
          ×
        </button>
      </div>
      {['source', 'reader', 'editor', 'diff', 'ver'].includes(role) && (
        <button
          disabled={source?.type !== 'source' || (role === 'diff' && right?.type !== 'source')}
          onClick={() => {
            if (source?.type === 'source')
              void root.toSimple(source.side, right?.type === 'source' ? right.side : undefined);
          }}
        >
          {root.L('Mở trong Simple', 'Open in Simple')}
        </button>
      )}
      <InputConnections node={node} />
      {role === 'source' ? (
        <SourceModule node={node} />
      ) : role === 'editor' || role === 'reader' ? (
        <EditorModule node={node} />
      ) : role === 'diff' ? (
        <ComparisonModule node={node} />
      ) : role === 'audit' ? (
        <AuditModule node={node} />
      ) : role === 'ver' ? (
        <VersionModule node={node} />
      ) : role.startsWith('delta') ? (
        <DeltaModule node={node} />
      ) : ['config', 'scenario', 'trial'].includes(role) ? (
        <TrialModule node={node} />
      ) : (
        <div className="studio-tool-content">{surfaces[role as Surface]}</div>
      )}
    </div>
  );
}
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
  const { root, slots, output: nodeOutput } = useModuleRuntime(),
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
  const [addMenu, setAddMenu] = useState<AddMenu | null>(null),
    pointer = useRef<XYPosition | null>(null),
    reconnecting = useRef(false);
  const handledFocus = useRef<typeof studio.focusRequest>(null);
  useEffect(() => {
    if (root.workbench !== 'advanced') {
      setAddMenu(null);
      pointer.current = null;
    }
  }, [root.workbench]);
  const flowElement = useRef<HTMLDivElement>(null),
    previousTab = useRef(tab),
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
  function positionAt(x: number, y: number): XYPosition {
    const el = flowElement.current!,
      rect = el.getBoundingClientRect(),
      scale = rect.width / el.offsetWidth;
    return flow!.screenToFlowPosition({ x: rect.left + (x - rect.left) / scale, y: rect.top + (y - rect.top) / scale });
  }
  const emptyCanvas = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest('.react-flow__pane') &&
    !target.closest('.react-flow__node, .react-flow__edge, .react-flow__controls, .react-flow__handle');
  function openAdd(screen: XYPosition, from?: AddMenu['from']) {
    if (!flow || trial.loading) return;
    setAddMenu({ screen, position: positionAt(screen.x, screen.y), workspace: active, from });
  }
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        !pointer.current ||
        trial.loading ||
        addMenu ||
        !flow
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest(
          'input, textarea, select, button, [contenteditable], .react-flow__node, [role=dialog], [role=separator]',
        )
      )
        return;
      if (!emptyCanvas(document.elementFromPoint(pointer.current.x, pointer.current.y))) return;
      e.preventDefault();
      e.stopPropagation();
      openAdd(pointer.current);
    };
    window.addEventListener('keydown', keydown, true);
    return () => window.removeEventListener('keydown', keydown, true);
  }, [flow, active, trial.loading, addMenu]);
  useEffect(() => {
    setAddMenu(null);
    pointer.current = null;
  }, [active, trial.loading]);
  const connectEnd: OnConnectEnd = (event, state) => {
    if (
      reconnecting.current ||
      state.isValid ||
      state.fromHandle?.type !== 'source' ||
      !state.fromNode ||
      !state.fromHandle.id
    )
      return;
    const screen = 'changedTouches' in event ? event.changedTouches[0] : event;
    if (screen && emptyCanvas(document.elementFromPoint(screen.clientX, screen.clientY)))
      openAdd({ x: screen.clientX, y: screen.clientY }, { source: state.fromNode.id, handle: state.fromHandle.id });
  };
  const choices: AddChoice[] = CATALOG.filter(
    role => !hide.includes((role === 'editor' ? 'edit' : role) as Tab),
  ).flatMap<AddChoice>(role => {
    if (!addMenu?.from) return [{ id: role, role, label: say(NAMES[role]) }];
    const origin = studio.nodes.find(n => n.id === addMenu.from!.source),
      output = origin && ports(origin.data.role).outputs.find(p => p.id === addMenu.from!.handle);
    const value = origin && nodeOutput(origin.id, addMenu.from.handle);
    if (role === 'ver' && value?.type === 'source' && !value.side.documentId) return [];
    return ports(role)
      .inputs.filter(p => p.type === output?.type)
      .map(p => ({ id: `${role}-${p.id}`, role, input: p.id, label: `${say(NAMES[role])} · ${portName(p, lang)}` }));
  });
  if (!addMenu?.from)
    choices.push(
      ...TEMPLATES.map(([template, vi, en]) => ({
        id: `template-${template}`,
        template,
        label: `Template · ${L(vi, en)}`,
      })),
    );
  function choose(choice: AddChoice) {
    if (!addMenu || addMenu.workspace !== active || trial.loading) {
      setAddMenu(null);
      return;
    }
    if (choice.template) studio.template(choice.template, addMenu.position);
    else if (choice.role) {
      if (
        addMenu.from &&
        !studio.addConnected(addMenu.from.source, addMenu.from.handle, choice.role, choice.input!, addMenu.position)
      ) {
        setAddMenu(null);
        return;
      } else if (!addMenu.from) studio.select(studio.add(choice.role, addMenu.position));
      if (['editor', 'diff', 'audit', 'ver'].includes(choice.role)) {
        const tab = choice.role === 'editor' ? 'edit' : (choice.role as Tab);
        previousTab.current = tab;
        setSettings({ tab });
      }
    }
    setAddMenu(null);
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
          <button disabled={!trial.enabled} onClick={() => void trial.saveCanvas()}>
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
