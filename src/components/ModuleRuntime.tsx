import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { WorkspaceScope, useWorkspaceSession } from '../sessions/WorkspaceSession';
import type { Session } from '../sessions/WorkspaceSession';
import { emptyComparison } from '../sessions/comparison-selection';
import type { ComparisonSelection, ComparisonSide } from '../sessions/comparison-selection';
import { useComparisonSession } from '../sessions/comparison-session';
import { useCompareReviewSession } from '../sessions/compare-review-session';
import { useBehaviorSession } from '../sessions/behavior-session';
import { useOperationSession } from '../sessions/operation-session';
import { useSectionAuditSession } from '../sessions/section-audit-session';
import { useManualCheckSession } from '../sessions/manual-check-session';
import { usePromptSession } from '../sessions/prompt-session';
import { emptySource, ports } from '../graph';
import type { StudioNode } from '../sessions/studio-session';
import type { DocumentComparison, ComparisonSource, OpenDocument } from '../workspace-types';
import type { OperationRequest, TextSelection } from '../operation-types';
import type { TrialConfig, TrialScenario } from '../trial-types';
import DocumentEditor from './DocumentEditor';
import ComparisonPanel from './ComparisonPanel';
import OperationPanel from './OperationPanel';
import { api } from '../api';
import { toMessage, setSettings } from '../settings';
import type { Message } from '../settings';
import { setPluginContext } from '../plugin-host';
import ComparisonSources from './ComparisonSources';
import { createPortal } from 'react-dom';
import { createSlots, ModuleSlotsProvider } from './module-slots';
import type { ModuleSlots } from './module-slots';
import { ModuleView } from './StudioCanvas';

export type Output =
  | { type: 'source'; side: ComparisonSide }
  | {
      type: 'comparison';
      result: DocumentComparison;
      left: ComparisonSource;
      right: ComparisonSource;
      diff?: OperationRequest['diff'];
    }
  | { type: 'selection'; selection: TextSelection }
  | { type: 'config'; record: TrialConfig }
  | { type: 'scenario'; record: TrialScenario };
type Runtime = {
  input: (id: string, port: string) => Output | undefined;
  output: (id: string, port: string) => Output | undefined;
  signature: (id: string, port?: string) => string;
  publish: (id: string, key: string, outputs: Record<string, Output | undefined>) => void;
  root: Session;
  slots: ModuleSlots;
};
const Context = createContext<Runtime | null>(null);
export const useModuleRuntime = () => useContext(Context)!;
export const sourceOf = (side: ComparisonSide): ComparisonSource =>
  side.documentId
    ? side.revisionId
      ? { kind: 'revision', revisionId: side.revisionId }
      : { kind: 'current', documentId: side.documentId }
    : { kind: 'text', text: side.text };
export function ModuleRuntimeProvider({ children }: { children: React.ReactNode }) {
  const root = useWorkspaceSession(),
    studio = root.studioModel;
  const [slots] = useState(createSlots);
  for (const node of studio.nodes)
    if (!slots.hosts.has(node.id)) slots.hosts.set(node.id, document.createElement('div'));
  const [values, setValues] = useState<Record<string, { key: string; outputs: Record<string, Output | undefined> }>>(
    {},
  );
  const documentAt = (id: string, port = 'source', seen = new Set<string>()): string => {
    if (seen.has(id)) return '';
    seen.add(id);
    const n = studio.nodes.find(n => n.id === id);
    if (!n) return '';
    const inputPort = n.data.role === 'diff' ? port : 'source',
      edge = studio.edges.find(e => e.target === id && e.targetHandle === inputPort);
    return edge
      ? documentAt(edge.source, edge.sourceHandle, seen)
      : n.data.role === 'diff'
        ? n.data.params.selection?.[port === 'A' ? 'left' : 'right']?.documentId || ''
        : n.data.params.documentId || n.data.params.source?.documentId || '';
  };
  const keyFor = (id: string, visited = new Set<string>(), port?: string): string => {
    if (visited.has(id)) return 'cycle';
    visited.add(id);
    const n = studio.nodes.find(n => n.id === id);
    if (!n) return 'missing';
    if (port && ports(n.data.role).outputs.some(p => p.id === port && p.type === 'source')) {
      const value = output(id, port),
        side = value?.type === 'source' ? value.side : undefined,
        doc = root.everything.find(d => d.id === side?.documentId);
      return JSON.stringify([
        root.active,
        side ? sourceOf(side) : null,
        side?.documentId && !side.revisionId ? [doc?.currentHash, doc?.missing] : null,
      ]);
    }
    const p = n.data.params,
      refs = [p.documentId, p.source?.documentId, p.selection?.left.documentId, p.selection?.right.documentId].filter(
        Boolean,
      );
    const state: unknown[] = refs.map(id => {
      const d = root.everything.find(d => d.id === id);
      return [id, d?.currentHash, d?.missing];
    });
    if (n.data.role === 'editor' || n.data.role === 'reader')
      state.push(['buffer', root.documentPanel(documentAt(id))?.version]);
    const record =
      n.data.role === 'config'
        ? root.trialModel.data.configs.find(r => r.id === p.recordId)
        : n.data.role === 'scenario'
          ? root.trialModel.data.scenarios.find(r => r.id === p.recordId)
          : undefined;
    const {
      label: _label,
      expanded: _expanded,
      split: _split,
      name: _name,
      manifestId: _manifest,
      selection,
      ...parameters
    } = p;
    return JSON.stringify([
      root.active,
      parameters,
      selection ? [selection.left, selection.right] : null,
      state,
      record?.revision,
      studio.edges
        .filter(e => e.target === id)
        .map(e => [e.targetHandle, e.sourceHandle, keyFor(e.source, new Set(visited), e.sourceHandle)]),
    ]);
  };
  const input = (id: string, port: string): Output | undefined => {
    const edge = studio.edges.find(e => e.target === id && e.targetHandle === port);
    return edge ? output(edge.source, edge.sourceHandle) : undefined;
  };
  const output = (id: string, port: string): Output | undefined => {
    const n = studio.nodes.find(n => n.id === id);
    if (!n) return;
    const p = n.data.params;
    if ((n.data.role === 'editor' || n.data.role === 'reader') && (port === 'saved' || port === 'source')) {
      const wired = input(id, 'source'),
        hasEdge = studio.edges.some(e => e.target === id && e.targetHandle === 'source');
      const side =
        wired?.type === 'source'
          ? wired.side
          : hasEdge
            ? undefined
            : p.documentId
              ? { ...emptySource(), documentId: p.documentId }
              : p.source;
      if (port === 'saved')
        return side?.documentId && !side.revisionId
          ? { type: 'source', side: { ...emptySource(), documentId: side.documentId } }
          : undefined;
      if (!side) return;
      if (side.documentId && !side.revisionId) {
        const panel = root.documentPanel(side.documentId);
        return panel ? { type: 'source', side: { ...emptySource(), text: panel.draft.content } } : undefined;
      }
      return { type: 'source', side };
    }
    if (n.data.role === 'source') return { type: 'source', side: p.source || emptySource() };
    if (n.data.role === 'ver') {
      const incoming = input(id, 'source'),
        inputDocument = incoming?.type === 'source' ? incoming.side.documentId : p.documentId;
      if (
        studio.edges.some(e => e.target === id && e.targetHandle === 'source') &&
        (incoming?.type !== 'source' || !incoming.side.documentId)
      )
        return;
      if (port === 'source') {
        const workspace =
            root.everything.find(d => d.id === inputDocument)?.workspaceId || p.workspaceId || root.active,
          owner = root.everything.find(d => d.id === p.source?.documentId)?.workspaceId;
        return p.source?.revisionId && (!owner || owner === workspace) ? { type: 'source', side: p.source } : undefined;
      }
    }
    if (n.data.role === 'diff' && (port === 'A' || port === 'B')) {
      const wired = input(id, port);
      if (wired?.type === 'source') return wired;
      if (studio.edges.some(e => e.target === id && e.targetHandle === port)) return;
      return { type: 'source', side: p.selection?.[port === 'A' ? 'left' : 'right'] || emptySource() };
    }
    if (n.data.role === 'config' || n.data.role === 'scenario') {
      if (p.dirty) return;
      const r =
        n.data.role === 'config'
          ? root.trialModel.data.configs.find(r => r.id === p.recordId)
          : root.trialModel.data.scenarios.find(r => r.id === p.recordId);
      if (!r || (p.baseRevision !== undefined && p.baseRevision !== r.revision)) return;
      return n.data.role === 'config'
        ? { type: 'config', record: r as TrialConfig }
        : { type: 'scenario', record: r as TrialScenario };
    }
    return values[id]?.key === keyFor(id) ? values[id].outputs[port] : undefined;
  };
  const publish: Runtime['publish'] = (id, key, outputs) =>
    setValues(previous =>
      previous[id]?.key === key && JSON.stringify(previous[id].outputs) === JSON.stringify(outputs)
        ? previous
        : { ...previous, [id]: { key, outputs } },
    );
  return (
    <Context.Provider
      value={{ root, slots, input, output, signature: (id, port) => keyFor(id, new Set(), port), publish }}
    >
      <ModuleSlotsProvider value={slots}>
        {children}
        {studio.nodes
          .filter(n => !['home', 'log', 'lib', 'set', 'plug'].includes(n.data.role))
          .map(n =>
            createPortal(<ModuleView node={n} />, slots.hosts.get(n.id)!, `${root.active}:${n.id}:${n.data.role}`),
          )}
      </ModuleSlotsProvider>
    </Context.Provider>
  );
}
export function ComparisonModule({ node }: { node: StudioNode }) {
  const r = useModuleRuntime(),
    root = r.root,
    studio = root.studioModel,
    key = r.signature(node.id);
  const selection = useMemo(() => {
    const local = node.data.params.selection || emptyComparison();
    const side = (port: 'A' | 'B') => {
      const v = r.output(node.id, port);
      return v?.type === 'source' ? v.side : emptySource();
    };
    return { ...local, left: side('A'), right: side('B') };
  }, [key, node.data.params.selection]);
  const split = node.data.params.split ?? root.split;
  useEffect(() => {
    if (node.data.params.split === undefined) studio.patch(node.id, { split: Math.max(150, split || 250) });
  }, []);
  const setSelection: React.Dispatch<React.SetStateAction<ComparisonSelection>> = action => {
    const next = typeof action === 'function' ? action(selection) : action;
    for (const [side, port] of [
      ['left', 'A'],
      ['right', 'B'],
    ] as const)
      if (JSON.stringify(selection[side]) !== JSON.stringify(next[side])) studio.disconnect(node.id, port);
    studio.patch(node.id, { selection: next });
  };
  const [operationDiff, setOperationDiff] = useState<OperationRequest['diff']>();
  const model = useComparisonSession({
    ...root.comparisonInput,
    selection,
    setSelection,
    onFact: setOperationDiff,
    publishContext: false,
  });
  const accepted = useRef<{ result: DocumentComparison; key: string } | null>(null);
  if (model.result && accepted.current?.result !== model.result) accepted.current = { result: model.result, key };
  const result = accepted.current?.key === key ? model.result : null;
  const pair = result
    ? {
        left: model.source(result.left),
        right: model.source(result.right),
        leftHash: result.left.contentHash,
        rightHash: result.right.contentHash,
      }
    : null;
  const reviewModel = useCompareReviewSession({
    result,
    diff: pair,
    workspaceId: result ? model.owner(result.right.documentId) || root.active : root.active,
  });
  const behaviorModel = useBehaviorSession({
    left: pair?.left,
    right: pair?.right,
    leftHash: pair?.leftHash || '',
    rightHash: pair?.rightHash || '',
    workspaceId: result ? model.owner(result.right.documentId) || root.active : '',
    documents: root.everything,
    created: root.created,
    active: node.data.visible && studio.selected === node.id,
  });
  useEffect(() => {
    r.publish(node.id, key, {
      result:
        result && !model.stale
          ? {
              type: 'comparison',
              result,
              left: model.source(result.left),
              right: model.source(result.right),
              diff: operationDiff || (pair ? { ...pair, factIds: result.facts.map(f => f.id) } : undefined),
            }
          : undefined,
    });
  }, [key, result, model.stale, operationDiff]);
  useEffect(() => {
    if (root.workbench === 'advanced' && studio.selected === node.id)
      setPluginContext({ comparison: result || undefined });
  }, [studio.selected, result, root.workbench]);
  const takeFact: typeof setOperationDiff = action => {
    setOperationDiff(action);
    studio.select(node.id);
  };
  return (
    <WorkspaceScope
      value={{
        ...root,
        split,
        setModuleSplit: value => studio.patch(node.id, { split: value }),
        comparison: selection,
        setComparison: setSelection,
        comparisonModel: { ...model, result },
        reviewModel,
        behaviorModel: { ...behaviorModel, tab: node.data.visible && studio.selected === node.id ? 'diff' : 'edit' },
        setOperationDiff: takeFact,
        operationDiff,
        sendToAudit: () => {
          studio.attach(node.id, 'result', 'audit', 'result');
          setSettings({ tab: 'audit' });
        },
      }}
    >
      <div className="module-comparison">
        <p>
          {root.L(
            'Nhận hai bản đầy đủ A/B qua cổng hoặc khung chọn của module này.',
            'Receive complete A/B sources through ports or this module’s picker.',
          )}
        </p>
        <button className="go" disabled={!model.ready || model.comparing} onClick={() => void model.compare()}>
          {model.comparing ? root.L('Đang phân giải…', 'Comparing…') : root.L('Phân giải A/B', 'Compare A/B')}
        </button>
        {model.error && <p role="alert">{root.say(model.error)}</p>}
        {result && (
          <p role="status">
            {root.L('Đã phân giải', 'Compared')} · {result.facts.length} {root.L('cụm thay đổi', 'change groups')}
          </p>
        )}
        <button
          aria-expanded={!!node.data.params.expanded}
          onClick={() => {
            studio.patch(node.id, { expanded: !node.data.params.expanded });
            studio.resize(node.id, node.data.params.expanded ? 400 : 1040);
          }}
        >
          {root.L('Khung chọn và phân tích', 'Picker and analysis')}
        </button>
        <div hidden={!node.data.params.expanded}>
          <ComparisonSources />
          <div
            className="work pair canvas-comparison"
            style={{ '--top': split ? `${split}px` : '250px' } as React.CSSProperties}
          >
            <div className="cells">
              <ComparisonPanel />
            </div>
          </div>
        </div>
      </div>
    </WorkspaceScope>
  );
}

export function useSourceContent(side: ComparisonSide | undefined) {
  const { root } = useModuleRuntime(),
    doc = root.everything.find(d => d.id === side?.documentId),
    key = JSON.stringify([
      side ? sourceOf(side) : null,
      side?.documentId && !side.revisionId ? [doc?.currentHash, doc?.missing] : null,
    ]);
  const [loaded, setLoaded] = useState<{
    key: string;
    content: string;
    hash: string;
    documentId: string;
    error: string;
  }>({ key: '', content: '', hash: '', documentId: '', error: '' });
  useEffect(() => {
    let cancelled = false;
    if (!side) {
      setLoaded({ key, content: '', hash: '', documentId: '', error: '' });
      return;
    }
    void (async () => {
      try {
        if (!side.documentId) {
          const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(side.text));
          return {
            content: side.text,
            hash: [...new Uint8Array(digest)].map(n => n.toString(16).padStart(2, '0')).join(''),
            documentId: '',
          };
        }
        if (side.revisionId) {
          const data = await api<{ content: string; revision: { contentHash: string; documentId: string } }>(
            `/revisions/${side.revisionId}`,
          );
          return { content: data.content, hash: data.revision.contentHash, documentId: data.revision.documentId };
        }
        const data = await api<OpenDocument>(`/documents/${side.documentId}`);
        return { content: data.content, hash: data.hash, documentId: data.document.id };
      } catch (error) {
        throw error;
      }
    })().then(
      data => {
        if (!cancelled && data) setLoaded({ ...data, key, error: '' });
      },
      error => {
        if (!cancelled) setLoaded({ key, content: '', hash: '', documentId: '', error: error.message });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key]);
  return loaded.key === key
    ? { ...loaded, loading: false }
    : { key, content: '', hash: '', documentId: '', error: '', loading: true };
}

export function EditorModule({ node }: { node: StudioNode }) {
  const r = useModuleRuntime(),
    root = r.root,
    studio = root.studioModel,
    key = r.signature(node.id),
    connected = r.input(node.id, 'source');
  const hasEdge = studio.edges.some(e => e.target === node.id && e.targetHandle === 'source');
  const side =
    connected?.type === 'source'
      ? connected.side
      : hasEdge
        ? undefined
        : node.data.params.documentId
          ? { ...emptySource(), documentId: node.data.params.documentId }
          : node.data.params.source;
  const documentId = side?.documentId && !side.revisionId ? side.documentId : '',
    panel = root.documentPanel(documentId);
  const [error, setError] = useState<Message>(''),
    [notice, setNotice] = useState<Message>(''),
    [busy, setBusy] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<TextSelection | null>(null),
    [recovery, setRecovery] = useState(false),
    [exporting, setExporting] = useState(false);
  const [navigation, setNavigation] = useState<Session['navigation']>(null),
    request = useRef(0);
  const latest = useRef(documentId);
  latest.current = documentId;
  useEffect(() => {
    if (node.id === 'reader' && root.navigation?.documentId === documentId) setNavigation(root.navigation);
  }, [root.navigation, documentId]);
  const perform = async (action: () => Promise<void>) => {
    const token = ++request.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      if (token === request.current) setError(toMessage(e));
    } finally {
      if (token === request.current) setBusy(false);
    }
  };
  useEffect(() => {
    setPendingSelection(null);
    setError('');
    if (documentId) void perform(() => root.loadPanel(documentId));
  }, [documentId]);
  const loaded = useSourceContent(documentId ? undefined : side);
  const dirty = !!panel && panel.draft.content !== panel.opened.content.replace(/\r\n/g, '\n');
  const promptModel = usePromptSession({
    documentId: documentId || node.id,
    value: panel?.draft.content || side?.text || '',
    kind: panel?.opened.document.kind || root.area,
  });
  useEffect(() => {
    if (root.workbench === 'advanced' && studio.selected === node.id)
      setPluginContext({
        file: panel
          ? {
              path: panel.opened.document.relativePath,
              kind: panel.opened.document.kind || root.area,
              text: panel.draft.content,
              saved: !dirty,
              write: text => root.changePanel(documentId, text),
            }
          : undefined,
      });
  }, [studio.selected, panel?.draft.content, panel?.opened.document.id, dirty, root.workbench]);
  useEffect(() => {
    r.publish(node.id, key, {
      selection: pendingSelection ? { type: 'selection', selection: pendingSelection } : undefined,
    });
  }, [key, pendingSelection]);
  const changeContent = (text: string) => {
    if (documentId) root.changePanel(documentId, text);
    else studio.patch(node.id, { source: { ...emptySource(), text } });
  };
  const capture: Session['capture'] = (range, text, source, hash) =>
    setPendingSelection(
      range.end > range.start
        ? { documentId, source, contentHash: hash, range, selectedText: text.slice(range.start, range.end) }
        : null,
    );
  const scoped: Session = {
    ...root,
    active: panel?.opened.document.workspaceId || root.active,
    area: panel?.opened.document.kind || root.area,
    opened: panel?.opened || null,
    draft: panel?.draft || null,
    busy: busy || !!panel?.busy,
    error,
    notice,
    dirty,
    external: !!panel && root.everything.find(d => d.id === documentId)?.currentHash !== panel.opened.hash,
    promptModel,
    pendingSelection,
    setPendingSelection,
    recovery,
    setRecovery,
    exporting,
    setExporting,
    perform,
    changeContent,
    capture,
    navigation,
    sendToAudit: () => {
      studio.attach(node.id, 'selection', 'audit', 'selection');
      setSettings({ tab: 'audit' });
    },
    setOpened: action => {
      const next = typeof action === 'function' ? action(panel?.opened || null) : action;
      if (next) root.updatePanel(next);
    },
    saveFile: () =>
      perform(async () => {
        await root.savePanel(documentId);
        if (latest.current === documentId)
          setNotice(['Đã lưu file và xác nhận revision.', 'File saved and its revision confirmed.']);
      }),
    restoreDraft: id =>
      perform(async () => {
        await root.restorePanel(documentId, id);
        if (latest.current === documentId) {
          setRecovery(false);
          setNotice([
            'Đã đưa bản khôi phục vào bản nháp. File trên đĩa chưa đổi.',
            'The recovery copy is now your draft. The file on disk has not changed.',
          ]);
        }
      }),
    load: id => {
      root.setNotice('');
      return root.loadPanel(id, true);
    },
    openDocument: id =>
      perform(async () => {
        await root.loadPanel(id, true);
        const current = root.documentPanel(id);
        if (current && latest.current === id && current.draft.content !== current.opened.content.replace(/\r\n/g, '\n'))
          setNotice(
            current.draft.expectedHash !== current.opened.hash
              ? [
                  'Đã phục hồi draft; file trên đĩa đã thay đổi. Lưu sẽ bị chặn để tránh ghi đè.',
                  'Your draft was restored, but the file on disk has changed. Saving is blocked so nothing is overwritten.',
                ]
              : ['Đã phục hồi draft chưa lưu.', 'Your unsaved draft was restored.'],
          );
      }),
    goLine: (line, text, focus = true) => setNavigation({ documentId, line, text, focus }),
  };
  return (
    <WorkspaceScope value={scoped}>
      <div className="module-editor">
        <label>
          {root.L('Tài liệu module', 'Module document')}
          <select
            aria-label={root.L('Tài liệu module', 'Module document')}
            value={documentId}
            disabled={hasEdge}
            onChange={e => studio.patch(node.id, { documentId: e.target.value })}
          >
            <option value="">{root.L('Văn bản riêng', 'Local text')}</option>
            {root.everything.map(d => (
              <option key={d.id} value={d.id}>
                {d.relativePath} · {root.folder(d.workspaceId)}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{root.say(error)}</p>}
        {notice && <p role="status">{root.say(notice)}</p>}
        {documentId ? (
          <DocumentEditor />
        ) : (
          <>
            <textarea
              aria-label={root.L('Văn bản module', 'Module text')}
              value={side?.documentId ? loaded.content : side?.text || ''}
              readOnly={hasEdge || !!side?.documentId}
              onChange={e => changeContent(e.target.value)}
            />
            {loaded.error && <p role="alert">{root.say(loaded.error)}</p>}
            {(hasEdge || !!side?.documentId) && side && (
              <button
                disabled={loaded.loading || !!loaded.error}
                onClick={() => {
                  studio.disconnect(node.id, 'source');
                  studio.patch(node.id, { source: { ...emptySource(), text: loaded.content } });
                }}
              >
                {root.L('Tạo bản soạn riêng từ nguồn', 'Create a local draft from source')}
              </button>
            )}
          </>
        )}
      </div>
    </WorkspaceScope>
  );
}

export function AuditModule({ node }: { node: StudioNode }) {
  const r = useModuleRuntime(),
    root = r.root,
    selection = r.input(node.id, 'selection'),
    comparison = r.input(node.id, 'result'),
    source = r.input(node.id, 'source');
  const loaded = useSourceContent(source?.type === 'source' ? source.side : undefined);
  const pending = useMemo<TextSelection | null>(
    () =>
      selection?.type === 'selection'
        ? selection.selection
        : source?.type === 'source' && !loaded.loading && !loaded.error
          ? {
              documentId: loaded.documentId,
              source: sourceOf(source.side),
              contentHash: loaded.hash,
              range: { start: 0, end: loaded.content.replace(/\r\n/g, '\n').length },
              selectedText: loaded.content.replace(/\r\n/g, '\n'),
            }
          : null,
    [selection?.type === 'selection' ? selection.selection : null, loaded.key, loaded.loading],
  );
  const [data, setData] = useState<OpenDocument | null>(null);
  useEffect(() => {
    let cancelled = false;
    setData(null);
    if (pending?.source.kind === 'current')
      void api<OpenDocument>(`/documents/${pending.documentId}`)
        .then(
          async d => {
            await root.loadPanel(pending.documentId);
            if (!cancelled) setData(d);
          },
          () => {},
        )
        .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pending?.documentId, pending?.contentHash]);
  const workspaceId = data?.document.workspaceId || node.data.params.workspaceId || root.active;
  const diff = comparison?.type === 'comparison' ? comparison.diff : undefined;
  const editing = data ? root.documentPanel(data.document.id) : undefined;
  const operationModel = useOperationSession({
    visible: node.data.visible && root.studioModel.selected === node.id && root.tab === 'audit',
    workspaceId,
    pending,
    diff,
    documents: root.everything,
    opened: editing?.opened || data,
    draft: editing?.draft.content ?? data?.content.replace(/\r\n/g, '\n'),
    apply: text => {
      if (data) {
        root.changePanel(data.document.id, text);
        const existing = root.studioModel.nodes.find(
          n =>
            ['editor', 'reader'].includes(n.data.role) &&
            n.data.params.documentId === data.document.id &&
            !root.studioModel.edges.some(e => e.target === n.id && e.targetHandle === 'source'),
        );
        if (existing) root.studioModel.open(existing.id);
        else root.studioModel.add('editor', undefined, { documentId: data.document.id });
      }
    },
    created: async id => root.created(workspaceId, id),
  });
  const material =
    operationModel.selections.length === 1 &&
    operationModel.mode === 'ai' &&
    !operationModel.stale(operationModel.selections[0])
      ? operationModel.selections[0]
      : null;
  const checks = operationModel.operation === 'audit' ? operationModel.own.set : null;
  const sectionModel = useSectionAuditSession({
    material,
    workspaceId,
    provider: operationModel.provider,
    model: operationModel.model,
    userRequest: operationModel.userRequest,
    checks: checks ? { name: checks.path, key: checks.key, checks: checks.checks } : undefined,
  });
  const own = operationModel.own.set,
    s = operationModel.selections[0];
  const manualModel = useManualCheckSession(
    `manual-check-${own ? `${own.key.split(':')[0]}-` : ''}${s ? `${s.contentHash}:${s.range.start}-${s.range.end}` : ''}`,
  );
  return (
    <WorkspaceScope
      value={{
        ...root,
        active: workspaceId,
        opened: data,
        pendingSelection: pending,
        operationDiff: diff,
        operationModel,
        sectionModel,
        manualModel,
      }}
    >
      <OperationPanel />
    </WorkspaceScope>
  );
}
