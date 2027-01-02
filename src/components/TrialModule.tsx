import React, { useEffect, useRef, useState } from 'react';
import { useModuleRuntime, sourceOf } from './ModuleRuntime';
import { WorkspaceScope } from '../sessions/WorkspaceSession';
import { newConfig, newScenario } from '../sessions/trial-session';
import { ConfigNode, ScenarioNode, ManifestNode } from './TrialNodes';
import type { StudioNode } from '../sessions/studio-session';
import type { TrialConfigInput, TrialScenarioInput } from '../trial-types';
import type { DocumentComparison } from '../workspace-types';
import { api } from '../api';
import { emptySource } from '../graph';

/** Each instance edits its own form. Records and pending writes remain owned by the workspace store. */
export default function TrialModule({ node }: { node: StudioNode }) {
  const r = useModuleRuntime(),
    root = r.root,
    service = root.trialModel,
    studio = root.studioModel,
    p = node.data.params,
    id = root.active;
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<{ key: string; result: DocumentComparison } | null>(null),
    [reading, setReading] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const patch = (value: Parameters<typeof service.patchNode>[2]) => service.patchNode(id, node.id, value);
  const inputConfig = r.input(node.id, 'config'),
    inputScenario = r.input(node.id, 'scenario');
  const has = (port: string) => studio.edges.some(e => e.target === node.id && e.targetHandle === port);
  const configId =
    node.data.role === 'config'
      ? p.recordId || ''
      : has('config')
        ? inputConfig?.type === 'config'
          ? inputConfig.record.id
          : ''
        : p.configId || '';
  const scenarioId =
    node.data.role === 'scenario'
      ? p.recordId || ''
      : has('scenario')
        ? inputScenario?.type === 'scenario'
          ? inputScenario.record.id
          : ''
        : p.scenarioId || '';
  const savedConfig = service.data.configs.find(c => c.id === configId),
    savedScenario = service.data.scenarios.find(s => s.id === scenarioId);
  const config =
    node.data.role === 'config'
      ? (p.form as TrialConfigInput) || savedConfig || newConfig()
      : savedConfig || newConfig();
  const scenario =
    node.data.role === 'scenario'
      ? (p.form as TrialScenarioInput) || savedScenario || newScenario()
      : savedScenario || newScenario();
  const dirty = !!p.dirty,
    busy = service.nodeBusy(id, node.id) || reading;
  const a = r.input(node.id, 'A'),
    b = r.input(node.id, 'B'),
    left = a?.type === 'source' ? a.side : emptySource(),
    right = b?.type === 'source' ? b.side : emptySource();
  const sourcesKey = JSON.stringify([
    left,
    right,
    configId,
    savedConfig?.revision,
    scenarioId,
    savedScenario?.revision,
    studio.edges.filter(e => e.target === node.id).map(e => [e.targetHandle, r.signature(e.source, e.sourceHandle)]),
  ]);
  useEffect(() => {
    setConfirmed(false);
  }, [sourcesKey]);
  const stale =
    !!p.recordId &&
    (node.data.role === 'config'
      ? p.baseRevision !== undefined && savedConfig?.revision !== p.baseRevision
      : node.data.role === 'scenario'
        ? p.baseRevision !== undefined && savedScenario?.revision !== p.baseRevision
        : false);
  async function act(work: () => Promise<void>) {
    setError('');
    setNotice('');
    try {
      await service.withNodeWrite(id, node.id, work);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    }
  }
  const selectConfig = (recordId: string) => {
    if (dirty) return;
    const record = service.data.configs.find(c => c.id === recordId);
    patch(
      node.data.role === 'config'
        ? { recordId, form: record || newConfig(), baseRevision: record?.revision || 0, dirty: false }
        : { configId: recordId },
    );
    setConfirmed(false);
  };
  const selectScenario = (recordId: string) => {
    if (dirty) return;
    const record = service.data.scenarios.find(c => c.id === recordId);
    patch(
      node.data.role === 'scenario'
        ? { recordId, form: record || newScenario(), baseRevision: record?.revision || 0, dirty: false }
        : { scenarioId: recordId },
    );
    setConfirmed(false);
  };
  const model: typeof service = {
    ...service,
    config,
    configId,
    configDirty: node.data.role === 'config' && dirty,
    scenario,
    scenarioId,
    scenarioDirty: node.data.role === 'scenario' && dirty,
    manifestId: p.manifestId || '',
    name: p.name || '',
    confirmed,
    busy,
    enabled: service.enabled && !busy,
    error:
      error ||
      (stale
        ? root.L(
            'Record đã đổi ở module hoặc phiên khác. Giữ bản đang sửa; tải lại record trước khi ghi.',
            'The record changed in another module or session. Your edits are kept; reload the record before saving.',
          )
        : ''),
    notice,
    selectConfig,
    selectScenario,
    setName: name => {
      patch({ name });
      setConfirmed(false);
    },
    setConfirmed,
    patchConfig: value => {
      patch({ form: { ...config, ...value }, dirty: true, baseRevision: p.baseRevision ?? savedConfig?.revision ?? 0 });
      setConfirmed(false);
    },
    patchScenario: value => {
      patch({
        form: { ...scenario, ...value },
        dirty: true,
        baseRevision: p.baseRevision ?? savedScenario?.revision ?? 0,
      });
      setConfirmed(false);
    },
    discardConfig: () => {
      patch({ form: savedConfig || newConfig(), baseRevision: savedConfig?.revision || 0, dirty: false });
    },
    discardScenario: () => {
      patch({ form: savedScenario || newScenario(), baseRevision: savedScenario?.revision || 0, dirty: false });
    },
    saveConfig: () =>
      act(async () => {
        const record = await service.writeConfig(
          id,
          config,
          p.recordId || '',
          p.baseRevision ?? savedConfig?.revision ?? 0,
        );
        patch({ recordId: record.id, baseRevision: record.revision, form: record, dirty: false });
        if (alive.current) setNotice('Đã lưu cấu hình.');
      }),
    saveScenario: () =>
      act(async () => {
        const record = await service.writeScenario(
          id,
          scenario,
          p.recordId || '',
          p.baseRevision ?? savedScenario?.revision ?? 0,
        );
        patch({ recordId: record.id, baseRevision: record.revision, form: record, dirty: false });
        if (alive.current) setNotice('Đã lưu tình huống.');
      }),
    selectManifest: manifestId => patch({ manifestId }),
    reload: () => {
      if (!dirty && !busy)
        void act(async () => {
          const data = await service.refreshRecords(id);
          if (node.data.role === 'config' && p.recordId) {
            const record = data.configs.find(c => c.id === p.recordId);
            if (!record) throw new Error('Không tìm thấy cấu hình, tình huống hoặc manifest này trong workspace này.');
            patch({ form: record, baseRevision: record.revision });
          }
          if (node.data.role === 'scenario' && p.recordId) {
            const record = data.scenarios.find(c => c.id === p.recordId);
            if (!record) throw new Error('Không tìm thấy cấu hình, tình huống hoặc manifest này trong workspace này.');
            patch({ form: record, baseRevision: record.revision });
          }
        });
    },
    prepare: sources =>
      act(async () => {
        if (!savedConfig || !savedScenario || !confirmed || preview?.key !== sourcesKey)
          throw new Error('Chọn cấu hình và tình huống đã lưu.');
        const manifest = await service.writeManifest(id, {
          ...sources,
          name: p.name || '',
          confirmed,
          configId,
          configRevision: savedConfig.revision,
          scenarioId,
          scenarioRevision: savedScenario.revision,
        });
        patch({ manifestId: manifest.id });
        if (alive.current) {
          setConfirmed(false);
          setNotice('Đã lưu manifest bất biến. Chưa thực thi.');
        }
      }),
  };
  const result = preview?.key === sourcesKey ? preview.result : null;
  const open = (role: string) => {
    const edge = studio.edges.find(e => e.target === node.id && e.targetHandle === role);
    return edge ? studio.open(edge.source) : studio.add(role === 'scenario' ? 'scenario' : 'config');
  };
  const check = async () => {
    const key = sourcesKey;
    setError('');
    setReading(true);
    setConfirmed(false);
    try {
      const result = await api<DocumentComparison>('/diff', { left: sourceOf(left), right: sourceOf(right) });
      if (alive.current) setPreview({ key, result });
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setReading(false);
    }
  };
  return (
    <WorkspaceScope
      value={{
        ...root,
        trialModel: model,
        studioModel: { ...studio, open },
        comparisonModel: {
          ...root.comparisonModel,
          result,
          stale: false,
          comparing: reading,
          source: provenance => sourceOf(provenance === result?.left ? left : right),
        },
      }}
    >
      {node.data.role === 'config' ? (
        <ConfigNode />
      ) : node.data.role === 'scenario' ? (
        <ScenarioNode />
      ) : (
        <>
          <div className="trial-inputs">
            <label>
              {root.L('Cấu hình đã lưu', 'Saved configuration')}
              <select disabled={has('config')} value={configId} onChange={e => selectConfig(e.target.value)}>
                <option value="">—</option>
                {service.data.configs.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} · r{c.revision}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {root.L('Tình huống đã lưu', 'Saved scenario')}
              <select disabled={has('scenario')} value={scenarioId} onChange={e => selectScenario(e.target.value)}>
                <option value="">—</option>
                {service.data.scenarios.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} · r{c.revision}
                  </option>
                ))}
              </select>
            </label>
            <button
              disabled={
                !service.enabled ||
                reading ||
                (!left.documentId && !left.text.trim()) ||
                (!right.documentId && !right.text.trim())
              }
              onClick={() => void check()}
            >
              {root.L('Kiểm tra đầu vào phiên thử', 'Check trial inputs')}
            </button>
          </div>
          <ManifestNode />
        </>
      )}
    </WorkspaceScope>
  );
}
