import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { ComparisonSelection } from './comparison-selection';
import type { WorkspaceDocument } from '../workspace-types';
import type {
  CanvasSnapshot,
  PrepareTrial,
  SavedCanvas,
  TrialConfig,
  TrialConfigInput,
  TrialManifest,
  TrialScenario,
  TrialScenarioInput,
  TrialStudio,
} from '../trial-types';
import type { useStudioSession } from './studio-session';
import { migrateCanvas } from '../graph';
import type { GraphSnapshot } from '../graph';
import type { GraphParams } from '../graph';

export const newConfig = (): TrialConfigInput => ({
  name: '',
  kind: 'agents',
  route: 'cli',
  provider: '',
  model: '',
  effort: '',
  target: '',
  sampleWorkspaceId: '',
});
export const newScenario = (): TrialScenarioInput => ({ name: '', task: '', expected: '' });
type Entry = {
  data: TrialStudio;
  ready: boolean;
  busy: boolean;
  restoring: boolean;
  restoreSerial: number;
  error: string;
  notice: string;
  config: TrialConfigInput;
  configId: string;
  configDirty: boolean;
  scenario: TrialScenarioInput;
  scenarioId: string;
  scenarioDirty: boolean;
  manifestId: string;
  name: string;
  confirmed: boolean;
  liveCanvas?: CanvasSnapshot | GraphSnapshot;
};
const entry = (): Entry => ({
  data: { configs: [], scenarios: [], manifests: [], canvas: null },
  ready: false,
  busy: false,
  restoring: false,
  restoreSerial: 0,
  error: '',
  notice: '',
  config: newConfig(),
  configId: '',
  configDirty: false,
  scenario: newScenario(),
  scenarioId: '',
  scenarioDirty: false,
  manifestId: '',
  name: '',
  confirmed: false,
});
type Input = {
  workspaceId: string;
  currentDocumentId?: string;
  initializing: boolean;
  restoreCanvas: boolean;
  studio: ReturnType<typeof useStudioSession>;
  comparison: ComparisonSelection;
  comparisonKey: string;
  setComparison: (value: ComparisonSelection) => void;
  hydrate: (workspaceIds: string[]) => Promise<unknown>;
};
/** Forms and requests belong to the workspace, independently of the three node views. */
export function useTrialSession(input: Input) {
  const cache = useRef(new Map<string, Entry>()),
    latest = useRef(input);
  latest.current = input;
  const [, update] = useState(0),
    previous = useRef(''),
    graphOwner = useRef('');
  const nodeWrites = useRef(new Set<string>());
  const get = (id: string) => {
    if (!cache.current.has(id)) cache.current.set(id, entry());
    return cache.current.get(id)!;
  };
  const current = get(input.workspaceId),
    refresh = () => update(n => n + 1);
  function capture(_id: string): GraphSnapshot {
    return latest.current.studio.snapshot();
  }
  async function restore(snapshot: CanvasSnapshot | GraphSnapshot, id: string) {
    const e = get(id),
      serial = ++e.restoreSerial;
    e.restoring = true;
    refresh();
    try {
      const graph = migrateCanvas(snapshot);
      if (snapshot.version === 1 && snapshot.reading === 'document' && latest.current.currentDocumentId) {
        const reader = graph.nodes.find(n => n.id === 'reader');
        if (reader) reader.params.documentId = latest.current.currentDocumentId;
      }
      const documentIds = [
        ...new Set(
          graph.nodes
            .flatMap(n => [
              n.params.source?.documentId,
              n.params.documentId,
              n.params.selection?.left.documentId,
              n.params.selection?.right.documentId,
            ])
            .filter(Boolean),
        ),
      ];
      const resolved = await Promise.allSettled(
        documentIds.map(documentId => api<{ document: WorkspaceDocument }>(`/documents/${documentId}`)),
      );
      const owners = [
        ...new Set(resolved.flatMap(r => (r.status === 'fulfilled' ? [r.value.document.workspaceId] : []))),
      ];
      if (owners.length) await latest.current.hydrate(owners);
      if (latest.current.workspaceId !== id || serial !== e.restoreSerial) return;
      latest.current.studio.restore(graph);
      graphOwner.current = id;
      if (snapshot.version === 1) latest.current.setComparison({ ...snapshot.comparison, run: 0 });
      if (resolved.some(r => r.status === 'rejected'))
        get(id).error = 'Một số nguồn đã mất hoặc không đọc được. Giữ tham chiếu đã lưu; không thay bằng nguồn khác.';
    } finally {
      if (serial === e.restoreSerial) {
        e.restoring = false;
        refresh();
      }
    }
  }
  async function load(id: string, restoreCanvas = true) {
    if (!id) return;
    const e = get(id);
    if (e.busy) return;
    e.busy = true;
    e.error = '';
    refresh();
    try {
      const data = await api<TrialStudio>(`/workspaces/${id}/studio`);
      // Keep unsaved forms on retry. Loading never silently discards them.
      e.data = data;
      const saved = e.liveCanvas || data.canvas?.snapshot;
      if (saved) {
        if (saved.version === 1) {
          if (!e.configDirty) {
            e.configId = saved.configId;
            e.config = data.configs.find(c => c.id === saved.configId) || newConfig();
          }
          if (!e.scenarioDirty) {
            e.scenarioId = saved.scenarioId;
            e.scenario = data.scenarios.find(c => c.id === saved.scenarioId) || newScenario();
          }
          e.manifestId = saved.manifestId;
        }
        if (restoreCanvas) await restore(saved, id);
      } else if (restoreCanvas && latest.current.workspaceId === id) {
        latest.current.studio.restore({ version: 2, nodes: [], edges: [], viewport: { x: 20, y: 20, zoom: 0.85 } });
        graphOwner.current = id;
      }
      if (!restoreCanvas && latest.current.workspaceId === id) graphOwner.current = id;
      e.ready = true;
    } catch (error) {
      e.error = String((error as Error).message);
    } finally {
      e.busy = false;
      refresh();
    }
  }
  useEffect(() => {
    if (input.initializing) return;
    const old = previous.current;
    if (old && old !== input.workspaceId && graphOwner.current === old) get(old).liveCanvas = capture(old);
    previous.current = input.workspaceId;
    const e = get(input.workspaceId);
    if (!e.ready)
      void load(input.workspaceId, input.restoreCanvas && (!!old || latest.current.studio.nodes.length === 0));
    else if (input.restoreCanvas) {
      const saved = e.liveCanvas ||
        e.data.canvas?.snapshot || {
          version: 2 as const,
          nodes: [],
          edges: [],
          viewport: { x: 20, y: 20, zoom: 0.85 },
        };
      void restore(saved, input.workspaceId).catch(error => {
        e.error = error.message;
        refresh();
      });
    }
  }, [input.workspaceId, input.initializing]);
  useEffect(() => {
    current.confirmed = false;
    refresh();
  }, [input.comparison.left, input.comparison.right, input.comparisonKey]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      const dirty =
        latest.current.studio.nodes.some(n => n.data.params.dirty) ||
        [...cache.current.entries()].some(
          ([id, e]) =>
            e.configDirty ||
            e.scenarioDirty ||
            (id !== latest.current.workspaceId &&
              e.liveCanvas?.version === 2 &&
              e.liveCanvas.nodes.some(n => n.params.dirty)),
        );
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  async function action(work: (e: Entry, id: string) => Promise<void>) {
    const id = input.workspaceId,
      e = get(id);
    if (!id || !e.ready || e.busy || e.restoring) return;
    e.busy = true;
    e.error = '';
    e.notice = '';
    refresh();
    try {
      await work(e, id);
    } catch (error) {
      e.error = (error as Error).message;
    } finally {
      e.busy = false;
      refresh();
    }
  }
  const selectConfig = (id: string) => {
    if (current.configDirty) return;
    current.configId = id;
    current.config = current.data.configs.find(c => c.id === id) || newConfig();
    current.confirmed = false;
    refresh();
  };
  const selectScenario = (id: string) => {
    if (current.scenarioDirty) return;
    current.scenarioId = id;
    current.scenario = current.data.scenarios.find(c => c.id === id) || newScenario();
    current.confirmed = false;
    refresh();
  };
  const patchConfig = (patch: Partial<TrialConfigInput>) => {
    current.config = { ...current.config, ...patch };
    current.configDirty = true;
    current.confirmed = false;
    refresh();
  };
  const patchScenario = (patch: Partial<TrialScenarioInput>) => {
    current.scenario = { ...current.scenario, ...patch };
    current.scenarioDirty = true;
    current.confirmed = false;
    refresh();
  };
  const discardConfig = () => {
    current.configDirty = false;
    selectConfig(current.configId);
  };
  const discardScenario = () => {
    current.scenarioDirty = false;
    selectScenario(current.scenarioId);
  };
  const saveConfig = () =>
    action(async (e, id) => {
      const saved = await api<TrialConfig>(`/workspaces/${id}/studio/configs`, {
        id: e.configId || null,
        expectedRevision: e.data.configs.find(c => c.id === e.configId)?.revision || 0,
        value: e.config,
      });
      e.data.configs = [...e.data.configs.filter(c => c.id !== saved.id), saved];
      e.configId = saved.id;
      e.config = saved;
      e.configDirty = false;
      e.notice = 'Đã lưu cấu hình.';
    });
  const saveScenario = () =>
    action(async (e, id) => {
      const saved = await api<TrialScenario>(`/workspaces/${id}/studio/scenarios`, {
        id: e.scenarioId || null,
        expectedRevision: e.data.scenarios.find(c => c.id === e.scenarioId)?.revision || 0,
        value: e.scenario,
      });
      e.data.scenarios = [...e.data.scenarios.filter(c => c.id !== saved.id), saved];
      e.scenarioId = saved.id;
      e.scenario = saved;
      e.scenarioDirty = false;
      e.notice = 'Đã lưu tình huống.';
    });
  const saveCanvas = () =>
    action(async (e, id) => {
      const snapshot = capture(id);
      e.data.canvas = await api<SavedCanvas>(
        `/workspaces/${id}/studio/canvas`,
        { expectedRevision: e.data.canvas?.revision || 0, snapshot },
        'PUT',
      );
      e.liveCanvas = snapshot;
      e.notice = 'Đã lưu canvas và nguồn A/B.';
    });
  const prepare = (sources: Pick<PrepareTrial, 'left' | 'right' | 'leftHash' | 'rightHash'>) =>
    action(async (e, id) => {
      if (e.configDirty || e.scenarioDirty) throw new Error('Lưu cấu hình và tình huống trước khi xác nhận phiên thử.');
      const config = e.data.configs.find(c => c.id === e.configId),
        scenario = e.data.scenarios.find(c => c.id === e.scenarioId);
      if (!config || !scenario) throw new Error('Chọn cấu hình và tình huống đã lưu.');
      const saved = await api<TrialManifest>(`/workspaces/${id}/studio/manifests`, {
        ...sources,
        name: e.name,
        confirmed: e.confirmed,
        configId: config.id,
        configRevision: config.revision,
        scenarioId: scenario.id,
        scenarioRevision: scenario.revision,
      });
      e.data.manifests = [saved, ...e.data.manifests];
      e.manifestId = saved.id;
      e.confirmed = false;
      e.notice = 'Đã lưu manifest bất biến. Chưa thực thi.';
    });
  return {
    ...current,
    busy: current.busy || current.restoring,
    // A workspace that is neither ready nor failed is still loading, also in the render between the end of initialization and the start of its load.
    loading:
      input.initializing ||
      (!!input.workspaceId && ((!current.ready && (current.busy || !current.error)) || current.restoring)),
    enabled: !!input.workspaceId && !input.initializing && current.ready && !current.busy && !current.restoring,
    nodeBusy: (id: string, nodeId: string) => nodeWrites.current.has(`${id}:${nodeId}`),
    withNodeWrite: async <T>(id: string, nodeId: string, work: () => Promise<T>) => {
      const key = `${id}:${nodeId}`;
      if (nodeWrites.current.has(key)) throw new Error('Đang ghi module này; hãy đợi.');
      nodeWrites.current.add(key);
      refresh();
      try {
        return await work();
      } finally {
        nodeWrites.current.delete(key);
        refresh();
      }
    },
    patchNode: (id: string, nodeId: string, params: Partial<GraphParams>) => {
      if (latest.current.workspaceId === id) latest.current.studio.patch(nodeId, params);
      else {
        const e = get(id);
        if (e.liveCanvas?.version === 2)
          e.liveCanvas = {
            ...e.liveCanvas,
            nodes: e.liveCanvas.nodes.map(n => (n.id === nodeId ? { ...n, params: { ...n.params, ...params } } : n)),
          };
      }
    },
    refreshRecords: async (id: string) => {
      const data = await api<TrialStudio>(`/workspaces/${id}/studio`),
        e = get(id);
      e.data = { ...data, canvas: e.data.canvas };
      refresh();
      return data;
    },
    writeConfig: async (id: string, value: TrialConfigInput, recordId: string, revision: number) => {
      const saved = await api<TrialConfig>(`/workspaces/${id}/studio/configs`, {
        id: recordId || null,
        expectedRevision: revision,
        value,
      });
      const e = get(id);
      e.data.configs = [...e.data.configs.filter(c => c.id !== saved.id), saved];
      refresh();
      return saved;
    },
    writeScenario: async (id: string, value: TrialScenarioInput, recordId: string, revision: number) => {
      const saved = await api<TrialScenario>(`/workspaces/${id}/studio/scenarios`, {
        id: recordId || null,
        expectedRevision: revision,
        value,
      });
      const e = get(id);
      e.data.scenarios = [...e.data.scenarios.filter(c => c.id !== saved.id), saved];
      refresh();
      return saved;
    },
    writeManifest: async (id: string, body: PrepareTrial) => {
      const saved = await api<TrialManifest>(`/workspaces/${id}/studio/manifests`, body);
      const e = get(id);
      e.data.manifests = [saved, ...e.data.manifests];
      refresh();
      return saved;
    },
    patchConfig,
    patchScenario,
    selectConfig,
    selectScenario,
    discardConfig,
    discardScenario,
    saveConfig,
    saveScenario,
    saveCanvas,
    prepare,
    setName: (name: string) => {
      current.name = name;
      current.confirmed = false;
      refresh();
    },
    setConfirmed: (confirmed: boolean) => {
      current.confirmed = confirmed;
      refresh();
    },
    selectManifest: (id: string) => {
      current.manifestId = id;
      refresh();
    },
    reload: () => {
      if (current.configDirty || current.scenarioDirty || current.busy) return;
      current.liveCanvas = undefined;
      current.ready = false;
      void load(input.workspaceId);
    },
  };
}
