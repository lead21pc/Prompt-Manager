import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import type { ComparisonSelection } from './comparison-selection';
import type { WorkspaceDocument } from '../workspace-types';
import type { CanvasSnapshot, PrepareTrial, SavedCanvas, TrialConfig, TrialConfigInput, TrialManifest, TrialScenario, TrialScenarioInput, TrialStudio } from '../trial-types';
import type { useStudioSession } from './studio-session';

export const newConfig = (): TrialConfigInput => ({ name: '', kind: 'agents', route: 'cli', provider: '', model: '', effort: '', target: '', sampleWorkspaceId: '' });
export const newScenario = (): TrialScenarioInput => ({ name: '', task: '', expected: '' });
type Entry = {
  data: TrialStudio; ready: boolean; busy: boolean; restoring: boolean; restoreSerial: number; error: string; notice: string;
  config: TrialConfigInput; configId: string; configDirty: boolean;
  scenario: TrialScenarioInput; scenarioId: string; scenarioDirty: boolean;
  manifestId: string; name: string; confirmed: boolean; liveCanvas?: CanvasSnapshot;
};
const entry = (): Entry => ({ data: { configs: [], scenarios: [], manifests: [], canvas: null }, ready: false, busy: false, restoring: false, restoreSerial: 0, error: '', notice: '', config: newConfig(), configId: '', configDirty: false, scenario: newScenario(), scenarioId: '', scenarioDirty: false, manifestId: '', name: '', confirmed: false });
type Input = {
  workspaceId: string; initializing: boolean; restoreCanvas: boolean; studio: ReturnType<typeof useStudioSession>; comparison: ComparisonSelection; comparisonKey: string;
  setComparison: (value: ComparisonSelection) => void; hydrate: (workspaceIds: string[]) => Promise<unknown>;
};
/** Forms and requests belong to the workspace, independently of the three node views. */
export function useTrialSession(input: Input) {
  const cache = useRef(new Map<string, Entry>()), latest = useRef(input); latest.current = input;
  const [, update] = useState(0), previous = useRef('');
  const get = (id: string) => { if (!cache.current.has(id)) cache.current.set(id, entry()); return cache.current.get(id)!; };
  const current = get(input.workspaceId), refresh = () => update(n => n + 1);
  function capture(id: string): CanvasSnapshot {
    const e = get(id), { studio, comparison } = latest.current;
    return { version: 1, ...studio.snapshot(), comparison: { ...comparison, run: 0 }, configId: e.configId, scenarioId: e.scenarioId, manifestId: e.manifestId };
  }
  async function restore(snapshot: CanvasSnapshot, id: string) {
    const e = get(id), serial = ++e.restoreSerial; e.restoring = true; refresh();
    try {
    const documentIds = [...new Set([snapshot.comparison.left.documentId, snapshot.comparison.right.documentId, ...snapshot.nodes.filter(n => n.id.startsWith('file:')).map(n => n.id.slice(5))].filter(Boolean))];
    const resolved = await Promise.allSettled(documentIds.map(documentId => api<{ document: WorkspaceDocument }>(`/documents/${documentId}`)));
    const owners = [...new Set(resolved.flatMap(r => r.status === 'fulfilled' ? [r.value.document.workspaceId] : []))];
    if (owners.length) await latest.current.hydrate(owners);
    if (latest.current.workspaceId !== id || serial !== e.restoreSerial) return;
    latest.current.studio.restore(snapshot); latest.current.setComparison({ ...snapshot.comparison, run: 0 });
    if (resolved.some(r => r.status === 'rejected')) get(id).error = 'Một số nguồn đã mất hoặc không đọc được. Giữ tham chiếu đã lưu; không thay bằng nguồn khác.';
    } finally { if (serial === e.restoreSerial) { e.restoring = false; refresh(); } }
  }
  async function load(id: string, restoreCanvas = true) {
    if (!id) return;
    const e = get(id); if (e.busy) return;
    e.busy = true; e.error = ''; refresh();
    try {
      const data = await api<TrialStudio>(`/workspaces/${id}/studio`);
      // Keep unsaved forms on retry. Loading never silently discards them.
      e.data = data;
      const saved = e.liveCanvas || data.canvas?.snapshot;
      if (saved) {
        if (!e.configDirty) { e.configId = saved.configId; e.config = data.configs.find(c => c.id === saved.configId) || newConfig(); }
        if (!e.scenarioDirty) { e.scenarioId = saved.scenarioId; e.scenario = data.scenarios.find(c => c.id === saved.scenarioId) || newScenario(); }
        e.manifestId = saved.manifestId;
        if (restoreCanvas) await restore(saved, id);
      }
      e.ready = true;
    } catch (error) { e.error = String((error as Error).message); }
    finally { e.busy = false; refresh(); }
  }
  useEffect(() => {
    if (input.initializing) return;
    const old = previous.current;
    if (old && old !== input.workspaceId && get(old).ready) get(old).liveCanvas = capture(old);
    previous.current = input.workspaceId;
    const e = get(input.workspaceId);
    if (!e.ready) void load(input.workspaceId, input.restoreCanvas);
    else if (e.liveCanvas && input.restoreCanvas) {
      void restore(e.liveCanvas, input.workspaceId).catch(error => { e.error = error.message; refresh(); });
    }
  }, [input.workspaceId, input.initializing]);
  useEffect(() => {
    current.confirmed = false; refresh();
  }, [input.comparison.left, input.comparison.right, input.comparisonKey]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if ([...cache.current.values()].some(e => e.configDirty || e.scenarioDirty)) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, []);
  async function action(work: (e: Entry, id: string) => Promise<void>) {
    const id = input.workspaceId, e = get(id); if (!id || !e.ready || e.busy || e.restoring) return;
    e.busy = true; e.error = ''; e.notice = ''; refresh();
    try { await work(e, id); } catch (error) { e.error = (error as Error).message; }
    finally { e.busy = false; refresh(); }
  }
  const selectConfig = (id: string) => { if (current.configDirty) return; current.configId = id; current.config = current.data.configs.find(c => c.id === id) || newConfig(); current.confirmed = false; refresh(); };
  const selectScenario = (id: string) => { if (current.scenarioDirty) return; current.scenarioId = id; current.scenario = current.data.scenarios.find(c => c.id === id) || newScenario(); current.confirmed = false; refresh(); };
  const patchConfig = (patch: Partial<TrialConfigInput>) => { current.config = { ...current.config, ...patch }; current.configDirty = true; current.confirmed = false; refresh(); };
  const patchScenario = (patch: Partial<TrialScenarioInput>) => { current.scenario = { ...current.scenario, ...patch }; current.scenarioDirty = true; current.confirmed = false; refresh(); };
  const discardConfig = () => { current.configDirty = false; selectConfig(current.configId); };
  const discardScenario = () => { current.scenarioDirty = false; selectScenario(current.scenarioId); };
  const saveConfig = () => action(async (e, id) => {
    const saved = await api<TrialConfig>(`/workspaces/${id}/studio/configs`, { id: e.configId || null, expectedRevision: e.data.configs.find(c => c.id === e.configId)?.revision || 0, value: e.config });
    e.data.configs = [...e.data.configs.filter(c => c.id !== saved.id), saved]; e.configId = saved.id; e.config = saved; e.configDirty = false; e.notice = 'Đã lưu cấu hình.';
  });
  const saveScenario = () => action(async (e, id) => {
    const saved = await api<TrialScenario>(`/workspaces/${id}/studio/scenarios`, { id: e.scenarioId || null, expectedRevision: e.data.scenarios.find(c => c.id === e.scenarioId)?.revision || 0, value: e.scenario });
    e.data.scenarios = [...e.data.scenarios.filter(c => c.id !== saved.id), saved]; e.scenarioId = saved.id; e.scenario = saved; e.scenarioDirty = false; e.notice = 'Đã lưu tình huống.';
  });
  const saveCanvas = () => action(async (e, id) => {
    const snapshot = capture(id);
    e.data.canvas = await api<SavedCanvas>(`/workspaces/${id}/studio/canvas`, { expectedRevision: e.data.canvas?.revision || 0, snapshot }, 'PUT');
    e.liveCanvas = snapshot; e.notice = 'Đã lưu canvas và nguồn A/B.';
  });
  const prepare = (sources: Pick<PrepareTrial, 'left' | 'right' | 'leftHash' | 'rightHash'>) => action(async (e, id) => {
    if (e.configDirty || e.scenarioDirty) throw new Error('Lưu cấu hình và tình huống trước khi xác nhận phiên thử.');
    const config = e.data.configs.find(c => c.id === e.configId), scenario = e.data.scenarios.find(c => c.id === e.scenarioId);
    if (!config || !scenario) throw new Error('Chọn cấu hình và tình huống đã lưu.');
    const saved = await api<TrialManifest>(`/workspaces/${id}/studio/manifests`, { ...sources, name: e.name, confirmed: e.confirmed, configId: config.id, configRevision: config.revision, scenarioId: scenario.id, scenarioRevision: scenario.revision });
    e.data.manifests = [saved, ...e.data.manifests]; e.manifestId = saved.id; e.confirmed = false; e.notice = 'Đã lưu manifest bất biến. Chưa thực thi.';
  });
  return { ...current, busy: current.busy || current.restoring, loading: input.initializing || !!input.workspaceId && (!current.ready && current.busy || current.restoring), enabled: !!input.workspaceId && !input.initializing && current.ready && !current.busy && !current.restoring,
    patchConfig, patchScenario, selectConfig, selectScenario, discardConfig, discardScenario, saveConfig, saveScenario, saveCanvas, prepare,
    setName: (name: string) => { current.name = name; current.confirmed = false; refresh(); },
    setConfirmed: (confirmed: boolean) => { current.confirmed = confirmed; refresh(); },
    selectManifest: (id: string) => { current.manifestId = id; refresh(); },
    reload: () => { if (current.configDirty || current.scenarioDirty || current.busy) return; current.liveCanvas = undefined; current.ready = false; void load(input.workspaceId); },
  };
}
