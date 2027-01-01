// What a canvas node shows: its frame with ports, and the surface of each kind of module.
import React, { useEffect, useState } from 'react';
import { Handle, NodeResizer, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { setSettings, useUi } from '../settings';
import type { Tab } from '../settings';
import type { StudioNode, Surface } from '../sessions/studio-session';
import { ports, portName, emptySource } from '../graph';
import type { Port } from '../graph';
import { useModuleRuntime, useSourceContent, ComparisonModule, EditorModule, AuditModule } from './ModuleRuntime';
import TrialModule from './TrialModule';
import VersionModule from './VersionModule';
import { Slot } from './module-slots';
import { api } from '../api';
import NodeSources from './NodeSources';
import { NAMES } from './canvas-catalog';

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
export const nodeTypes = { studio: StudioNodeView };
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
