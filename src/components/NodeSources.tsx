import React from 'react';
import { useModuleRuntime } from './ModuleRuntime';
import type { Output } from './ModuleRuntime';
import { ports, portName, emptySource } from '../graph';
import type { ComparisonSide } from '../sessions/comparison-selection';

/** Read-only descriptions of graph inputs. Never resolves a different source or publishes runtime values. */
export default function NodeSources({ nodeId }: { nodeId: string }) {
  const r = useModuleRuntime(),
    { root } = r,
    { studioModel: studio, L } = root,
    node = studio.nodes.find(n => n.id === nodeId);
  if (!node) return null;
  const p = node.data.params,
    role = node.data.role;
  function describe(
    value: Output | undefined,
    producer?: string,
    output?: string,
  ): { text: string; warning?: boolean } {
    if (!value) {
      const from = producer ? studio.nodes.find(n => n.id === producer)?.data.role : role;
      if (from === 'config')
        return { text: L('Chưa chọn cấu hình đã lưu', 'No saved configuration chosen'), warning: true };
      if (from === 'scenario')
        return { text: L('Chưa chọn tình huống đã lưu', 'No saved scenario chosen'), warning: true };
      return { text: L('Nguồn chưa sẵn sàng', 'Source not ready'), warning: true };
    }
    if (value.type === 'source') {
      const side = value.side,
        doc = root.everything.find(d => d.id === side.documentId);
      if (side.documentId) {
        const name = doc
          ? `${doc.relativePath} · ${root.folder(doc.workspaceId)}`
          : `${L('File', 'File')} ${side.documentId.slice(0, 8)}`;
        if (side.revisionId)
          return { text: `${name} · ${L('revision đã ghim', 'pinned revision')} ${side.revisionId.slice(0, 8)}` };
        return {
          text: `${name} · ${L('file đã lưu', 'saved file')}${doc?.missing ? L(' · không tìm thấy file', ' · file missing') : !doc ? L(' · thông tin file chưa nạp', ' · file metadata not loaded') : ''}`,
          warning: !!doc?.missing || !doc,
        };
      }
      const owner = studio.nodes.find(n => n.id === producer);
      if (output === 'source' && owner && ['reader', 'editor'].includes(owner.data.role)) {
        const input = r.input(owner.id, 'source'),
          reference =
            input?.type === 'source'
              ? input.side
              : owner.data.params.documentId
                ? { documentId: owner.data.params.documentId }
                : owner.data.params.source;
        const doc = root.everything.find(d => d.id === reference?.documentId);
        return {
          text: `${L('Bản đang soạn', 'Live draft')}${doc ? ` · ${doc.relativePath} · ${root.folder(doc.workspaceId)}` : ''}`,
        };
      }
      return { text: side.text.length ? L('Văn bản dán', 'Pasted text') : L('Văn bản trống', 'Empty text') };
    }
    if (value.type === 'selection')
      return { text: `${L('Vùng chọn', 'Selection')} · ${value.selection.contentHash.slice(0, 8)}` };
    if (value.type === 'comparison') return { text: L('Kết quả so sánh A/B', 'A/B comparison result') };
    return { text: `${value.record.name} · r${value.record.revision}` };
  }
  const rows: { id: string; label: string; text: string; warning?: boolean; origin?: string }[] = [];
  const text = (side: ComparisonSide): Output => ({ type: 'source', side });
  for (const port of ports(role).inputs) {
    const edge = studio.edges.find(e => e.target === nodeId && e.targetHandle === port.id),
      value = edge ? r.input(nodeId, port.id) : undefined;
    let detail: ReturnType<typeof describe>;
    if (edge) {
      const producer = studio.nodes.find(n => n.id === edge.source);
      detail = describe(value, edge.source, edge.sourceHandle);
      if (role === 'ver' && value?.type === 'source' && !value.side.documentId)
        detail = {
          text: L('Cần file hoặc revision có định danh tài liệu', 'Requires a file or revision reference'),
          warning: true,
        };
      const label = producer?.data.params.label || edge.source;
      detail.text = `${label} → ${detail.text}`;
    } else if (role === 'diff')
      detail = describe(text(p.selection?.[port.id === 'A' ? 'left' : 'right'] || emptySource()));
    else if (['editor', 'reader'].includes(role)) {
      const side = p.documentId ? { ...emptySource(), documentId: p.documentId } : p.source || emptySource();
      detail = describe(text(side));
      if (side.documentId && !side.revisionId) detail.text = `${detail.text} · ${L('đang soạn', 'editing')}`;
    } else if (role === 'ver')
      detail = p.documentId
        ? describe(text({ ...emptySource(), documentId: p.documentId }))
        : { text: L('Chọn tài liệu tại module', 'Choose a module document') };
    else if (role === 'trial' && ['A', 'B'].includes(port.id))
      detail = { text: L('Chưa nối nguồn đầy đủ', 'No complete source connected'), warning: true };
    else if (role === 'trial' && ['config', 'scenario'].includes(port.id)) {
      const record =
        port.id === 'config'
          ? root.trialModel.data.configs.find(v => v.id === p.configId)
          : root.trialModel.data.scenarios.find(v => v.id === p.scenarioId);
      detail = record
        ? { text: `${record.name} · r${record.revision}` }
        : { text: L('Chưa chọn bản đã lưu', 'No saved record selected'), warning: true };
    } else detail = { text: L('Chưa nối · giá trị tại module', 'Unconnected · local module input') };
    rows.push({ id: port.id, label: portName(port, root.lang), ...detail, origin: edge?.source });
  }
  if (role === 'source')
    rows.push({ id: 'source', label: L('Nguồn', 'Source'), ...describe(r.output(nodeId, 'source')) });
  if (role === 'ver' && p.source?.revisionId)
    rows.push({ id: 'pinned', label: L('Đầu ra', 'Output'), ...describe(r.output(nodeId, 'source')) });
  if (['config', 'scenario'].includes(role))
    rows.push({
      id: 'record',
      label: L('Đầu ra', 'Output'),
      ...(p.dirty
        ? { text: L('Đang sửa · chưa phát bản đã lưu', 'Editing · saved output unavailable'), warning: true }
        : describe(r.output(nodeId, role))),
    });
  if (!rows.length) return null;
  return (
    <div className="node-source-summary nodrag nopan nowheel" aria-label={L('Tóm tắt nguồn', 'Source summary')}>
      {rows.map(row => (
        <button
          key={row.id}
          type="button"
          data-summary-port={row.id}
          data-warning={!!row.warning}
          disabled={!row.origin}
          title={
            row.origin
              ? `${row.label}: ${row.text} · ${L('Đi tới nguồn', 'Go to source')}`
              : `${row.label}: ${row.text}`
          }
          onClick={() => {
            if (row.origin) studio.open(row.origin);
          }}
        >
          <strong>{row.label}</strong>
          <span>{row.text}</span>
        </button>
      ))}
    </div>
  );
}
