import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { WorkspaceError, WorkspaceStore } from './workspace';
import { isSurface, SURFACES } from '../src/trial-types';
import { validateGraph } from '../src/graph';
import type { GraphSnapshot } from '../src/graph';
import type {
  CanvasItem,
  CanvasSnapshot,
  PrepareTrial,
  SavedCanvas,
  TrialConfig,
  TrialConfigInput,
  TrialManifest,
  TrialRecord,
  TrialScenario,
  TrialScenarioInput,
  TrialStudio,
} from '../src/trial-types';

const bad = (message: string): never => {
  throw new WorkspaceError(message);
};
function text(value: unknown, name: string, max = 500, required = false): string {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    bad(`${name} trống hoặc không hợp lệ.`);
  return value as string;
}
function object(value: any) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) bad('Dữ liệu phiên thử không hợp lệ.');
  return value;
}
function choice<T extends string>(value: any, values: readonly T[]): T {
  if (!values.includes(value)) bad('Lựa chọn phiên thử không hợp lệ.');
  return value;
}
function integer(value: any) {
  if (!Number.isSafeInteger(value) || value < 0) bad('Revision phiên thử không hợp lệ.');
  return value as number;
}
function coordinate(value: any, min = -1000000, max = 1000000) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    bad('Tọa độ canvas không hợp lệ.');
  return value as number;
}
function item(value: any): CanvasItem {
  if (
    typeof value !== 'string' ||
    !(isSurface(value) || ['A', 'B', 'editor'].includes(value) || /^file:[\w-]{1,100}$/.test(value))
  )
    bad('Node canvas không hợp lệ.');
  return value;
}

/** M3 uses namespaced rows in the existing state table. No migration or changes to document/draft storage. */
export class TrialStore {
  constructor(readonly store: WorkspaceStore) {}
  createBoard(value: unknown, canvas?: unknown) {
    const name = text(value, 'Tên board', 80, true).trim();
    if (/[<>:"/\\|?*\x00-\x1f]/.test(name) || /^\.+$/.test(name)) bad('Tên board không hợp lệ.');
    let snapshot: GraphSnapshot = { version: 2, nodes: [], edges: [], viewport: { x: 20, y: 20, zoom: 0.85 } };
    if (canvas !== undefined) {
      try {
        snapshot = validateGraph(canvas);
      } catch {
        bad('Canvas graph không hợp lệ.');
      }
    }
    const boards = path.join(fs.realpathSync(path.dirname(path.resolve(this.store.directory))), 'boards');
    try {
      fs.mkdirSync(boards);
    } catch (error: any) {
      if (error.code !== 'EEXIST') throw error;
    }
    if (fs.lstatSync(boards).isSymbolicLink() || !fs.statSync(boards).isDirectory()) bad('Thư mục board không hợp lệ.');
    const root = path.join(boards, `${name.replace(/[. ]+$/g, '') || 'board'}-${randomUUID()}`);
    fs.mkdirSync(root);
    try {
      return this.store.transaction(() => {
        const workspace = this.store.register(root, false);
        this.write(this.prefix(workspace.id) + 'canvas', { revision: 1, snapshot });
        return workspace;
      });
    } catch (error) {
      fs.rmdirSync(root);
      throw error;
    }
  }
  private prefix(workspaceId: string) {
    this.store.workspace(workspaceId);
    return `studio:m3:${workspaceId}:`;
  }
  private read<T>(key: string): T | null {
    const row = this.store.db.prepare('SELECT value FROM state WHERE key=?').get(key) as { value: string } | undefined;
    if (!row) return null;
    try {
      const value = JSON.parse(row.value);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
      return value;
    } catch {
      throw new WorkspaceError('Dữ liệu phiên thử hỏng; giữ nguyên dữ liệu, không reset.', 500);
    }
  }
  private write(key: string, value: unknown) {
    this.store.db
      .prepare('INSERT INTO state(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run(key, JSON.stringify(value));
  }
  private record<T>(workspaceId: string, kind: string, id: string): TrialRecord<T> {
    const result = this.read<TrialRecord<T>>(this.prefix(workspaceId) + kind + ':' + text(id, 'ID', 100, true));
    if (!result)
      throw new WorkspaceError('Không tìm thấy cấu hình, tình huống hoặc manifest này trong workspace này.', 404);
    if (
      result.id !== id ||
      result.workspaceId !== workspaceId ||
      !Number.isSafeInteger(result.revision) ||
      result.revision < 1
    )
      throw new WorkspaceError('Metadata phiên thử hỏng; không ghi đè.', 500);
    if (kind === 'config') this.configValue(result);
    if (kind === 'scenario') this.scenarioValue(result);
    return result;
  }
  list(workspaceId: string): TrialStudio {
    const prefix = this.prefix(workspaceId),
      rows = this.store.db
        .prepare('SELECT key FROM state WHERE substr(key,1,?)=? ORDER BY key')
        .all(prefix.length, prefix) as { key: string }[];
    const configs: TrialConfig[] = [],
      scenarios: TrialScenario[] = [],
      manifests: TrialManifest[] = [];
    for (const { key } of rows) {
      const suffix = key.slice(prefix.length),
        split = suffix.indexOf(':'),
        kind = suffix.slice(0, split),
        id = suffix.slice(split + 1);
      if (kind === 'config') configs.push(this.record<TrialConfigInput>(workspaceId, kind, id));
      else if (kind === 'scenario') scenarios.push(this.record<TrialScenarioInput>(workspaceId, kind, id));
      else if (kind === 'manifest') {
        const m = this.checkManifest(workspaceId, id, this.read<TrialManifest>(key));
        manifests.push(m);
      }
    }
    const canvas = this.read<SavedCanvas>(prefix + 'canvas');
    if (canvas) {
      integer(canvas.revision);
      if (canvas.revision < 1) bad('Revision canvas hỏng.');
      this.canvas(canvas.snapshot);
    }
    return { configs, scenarios, manifests: manifests.sort((a, b) => b.createdAt - a.createdAt), canvas };
  }
  /** A stored manifest, checked as list() checks it. It is never rewritten; a run refers to it by id. */
  manifest(workspaceId: string, id: string): TrialManifest {
    const m = this.read<TrialManifest>(this.prefix(workspaceId) + 'manifest:' + text(id, 'ID', 100, true));
    if (!m) throw new WorkspaceError('Manifest không tồn tại trong workspace này.', 404);
    return this.checkManifest(workspaceId, id, m);
  }
  private checkManifest(workspaceId: string, id: string, m: TrialManifest | null): TrialManifest {
    if (
      !m ||
      m.id !== id ||
      m.workspaceId !== workspaceId ||
      m.status !== 'prepared' ||
      m.execution !== null ||
      !m.left?.provenance ||
      !m.right?.provenance
    )
      throw new WorkspaceError('Manifest phiên thử hỏng; không reset.', 500);
    text(m.name, 'Tên manifest', 200, true);
    coordinate(m.createdAt, 0, Number.MAX_SAFE_INTEGER);
    this.configValue(m.config);
    this.scenarioValue(m.scenario);
    for (const record of [m.config, m.scenario]) {
      text(record.id, 'ID', 100, true);
      if (record.workspaceId !== workspaceId || integer(record.revision) < 1) bad('Metadata manifest hỏng.');
    }
    for (const source of [m.left, m.right]) {
      text(source.content, 'Nội dung manifest', Number.MAX_SAFE_INTEGER);
      choice(source.provenance.kind, ['text', 'current', 'revision']);
      text(source.provenance.documentId, 'Document ID', 100);
      text(source.provenance.relativePath, 'Đường dẫn nguồn', 32768);
      choice(source.provenance.type, ['text', 'markdown', 'yaml']);
      if (!/^[a-f0-9]{64}$/.test(source.provenance.contentHash)) bad('Hash manifest hỏng.');
      if (source.provenance.kind === 'revision') text(source.provenance.revisionId, 'Revision ID', 100, true);
      if (source.workspaceId !== null) text(source.workspaceId, 'Workspace ID', 100, true);
    }
    const placement =
      m.config.kind === 'prompt'
        ? 'user-message'
        : m.config.kind === 'ci'
          ? 'instruction-field'
          : m.config.route === 'cli'
            ? 'instruction-file'
            : 'api-instructions';
    const evidence =
      m.config.route === 'cli'
        ? 'cli-test-drive'
        : m.config.route === 'api'
          ? 'api-response-comparison'
          : m.config.route;
    if (m.inputPlacement !== placement || m.evidenceKind !== evidence)
      bad('Ý nghĩa bằng chứng trong manifest không hợp lệ.');
    return m;
  }
  private save<T>(workspaceId: string, kind: string, id: string | null, revision: number, value: T): TrialRecord<T> {
    const prefix = this.prefix(workspaceId);
    integer(revision);
    return this.store.transaction(() => {
      const old = id ? this.record<T>(workspaceId, kind, id) : null;
      if ((old?.revision || 0) !== revision)
        throw new WorkspaceError(
          'Mục này đã đổi ở phiên khác. Bản đang sửa được giữ nguyên; hãy tải lại trước khi ghi.',
          409,
        );
      const result = {
        ...value,
        id: old?.id || randomUUID(),
        workspaceId,
        revision: revision + 1,
        updatedAt: Date.now(),
      };
      this.write(prefix + kind + ':' + result.id, result);
      return result;
    });
  }
  private configValue(value: any): TrialConfigInput {
    const v = object(value);
    const kind = choice(v.kind, ['agents', 'ci', 'prompt'] as const),
      route = choice(v.route, ['cli', 'api', 'browser-external', 'browser-internal'] as const);
    if (kind === 'agents' ? !['cli', 'api'].includes(route) : !route.startsWith('browser-'))
      bad('Tuyến thử không phù hợp loại tài liệu.');
    const provider = text(v.provider, 'Provider', 100, kind === 'agents'),
      model = text(v.model, 'Model', 300, kind === 'agents');
    const sampleWorkspaceId = text(v.sampleWorkspaceId, 'Workspace mẫu', 100);
    const target = text(v.target, 'Vùng đích', 300, kind !== 'agents');
    if (kind !== 'agents' && !['chatgpt', 'chatgpt-project', 'claude-project', 'gemini-skill'].includes(target))
      bad('Nền tảng đích không hợp lệ.');
    return {
      name: text(v.name, 'Tên cấu hình', 200, true),
      kind,
      route,
      provider: kind === 'agents' ? provider : '',
      model: kind === 'agents' ? model : '',
      effort: kind === 'agents' ? text(v.effort, 'Effort', 100) : '',
      target: kind === 'agents' ? '' : target,
      sampleWorkspaceId: route === 'cli' ? sampleWorkspaceId : '',
    };
  }
  config(workspaceId: string, body: any): TrialConfig {
    object(body);
    const value = this.configValue(body.value);
    if (value.sampleWorkspaceId) this.store.workspace(value.sampleWorkspaceId);
    return this.save(workspaceId, 'config', body.id || null, body.expectedRevision, value);
  }
  private scenarioValue(value: any): TrialScenarioInput {
    const v = object(value);
    return {
      name: text(v.name, 'Tên tình huống', 200, true),
      task: text(v.task, 'Nhiệm vụ / đầu vào', 200000, true),
      expected: text(v.expected, 'Tiêu chí đánh giá', 200000, true),
    };
  }
  scenario(workspaceId: string, body: any): TrialScenario {
    object(body);
    return this.save(workspaceId, 'scenario', body.id || null, body.expectedRevision, this.scenarioValue(body.value));
  }
  prepare(workspaceId: string, input: PrepareTrial): TrialManifest {
    const prefix = this.prefix(workspaceId);
    object(input);
    if (input.confirmed !== true) bad('Cần xác nhận đầu vào đầy đủ trước khi lưu manifest.');
    const name = text(input.name, 'Tên phiên thử', 200, true);
    const resolve = (source: PrepareTrial['left'], expectedHash: string) => {
      const resolved = this.store.comparisonSource(source);
      if (resolved.provenance.contentHash !== expectedHash)
        throw new WorkspaceError('Nguồn A/B đã đổi. Phân giải lại rồi xác nhận trước khi lưu manifest.', 409);
      return {
        ...resolved,
        workspaceId: resolved.provenance.documentId
          ? this.store.document(resolved.provenance.documentId).workspaceId
          : null,
      };
    };
    const left = resolve(input.left, input.leftHash),
      right = resolve(input.right, input.rightHash);
    return this.store.transaction(() => {
      const config = this.record<TrialConfigInput>(workspaceId, 'config', input.configId),
        scenario = this.record<TrialScenarioInput>(workspaceId, 'scenario', input.scenarioId);
      if (config.revision !== input.configRevision || scenario.revision !== input.scenarioRevision)
        throw new WorkspaceError('Cấu hình hoặc tình huống đã đổi. Tải lại trước khi xác nhận.', 409);
      const result: TrialManifest = {
        id: randomUUID(),
        workspaceId,
        name,
        createdAt: Date.now(),
        status: 'prepared',
        execution: null,
        config,
        scenario,
        left,
        right,
        inputPlacement:
          config.kind === 'prompt'
            ? 'user-message'
            : config.kind === 'ci'
              ? 'instruction-field'
              : config.route === 'cli'
                ? 'instruction-file'
                : 'api-instructions',
        evidenceKind:
          config.route === 'cli' ? 'cli-test-drive' : config.route === 'api' ? 'api-response-comparison' : config.route,
      };
      this.write(prefix + 'manifest:' + result.id, result);
      return result;
    });
  }
  private canvas(value: any): CanvasSnapshot | GraphSnapshot {
    if (value?.version === 2) {
      try {
        return validateGraph(value);
      } catch {
        return bad('Canvas graph không hợp lệ.');
      }
    }
    object(value);
    if (value.version !== 1) bad('Phiên bản canvas không hỗ trợ; không ghi đè.');
    if (
      !Array.isArray(value.nodes) ||
      value.nodes.length > 500 ||
      !Array.isArray(value.active) ||
      value.active.length > 500
    )
      bad('Danh sách node không hợp lệ.');
    const nodes = value.nodes.map((n: any) => {
      object(n);
      return {
        id: item(n.id),
        position: { x: coordinate(n.position?.x), y: coordinate(n.position?.y) },
        width: coordinate(n.width, 200, 10000),
        ...(n.height == null ? {} : { height: coordinate(n.height, 100, 10000) }),
        ...(n.zIndex == null ? {} : { zIndex: coordinate(n.zIndex, 0) }),
      };
    });
    if (new Set(nodes.map(n => n.id)).size !== nodes.length) bad('Node canvas bị trùng.');
    const active = value.active.map(item);
    if (active.some(id => !nodes.some(n => n.id === id))) bad('Node đang mở thiếu vị trí.');
    const placement = Object.fromEntries(
      SURFACES.map(id => [id, choice(value.placement?.[id], ['embedded', 'floating', 'docked'] as const)]),
    ) as CanvasSnapshot['placement'];
    const c = object(value.comparison),
      side = (v: any) => {
        object(v);
        return {
          documentId: text(v.documentId, 'Document ID', 100),
          revisionId: text(v.revisionId, 'Revision ID', 100),
          text: text(v.text, 'Nguồn dán', 4 * 1024 * 1024),
        };
      };
    if (!Array.isArray(c.candidates) || c.candidates.length > 1000) bad('Danh sách nguồn không hợp lệ.');
    return {
      version: 1,
      nodes,
      active,
      placement,
      viewport: {
        x: coordinate(value.viewport?.x),
        y: coordinate(value.viewport?.y),
        zoom: coordinate(value.viewport?.zoom, 0.2, 1.6),
      },
      reading: choice(value.reading, ['document', 'left', 'right'] as const),
      comparison: {
        left: side(c.left),
        right: side(c.right),
        candidates: c.candidates.map((id: any) => text(id, 'Document ID', 100, true)),
        run: 0,
      },
      configId: text(value.configId, 'Cấu hình ID', 100),
      scenarioId: text(value.scenarioId, 'Tình huống ID', 100),
      manifestId: text(value.manifestId, 'Manifest ID', 100),
    };
  }
  saveCanvas(workspaceId: string, body: any): SavedCanvas {
    object(body);
    const key = this.prefix(workspaceId) + 'canvas',
      snapshot = this.canvas(body.snapshot);
    integer(body.expectedRevision);
    return this.store.transaction(() => {
      const old = this.read<SavedCanvas>(key);
      if (old) {
        if (!old.revision || !Number.isSafeInteger(old.revision))
          throw new WorkspaceError('Canvas hỏng; không ghi đè.', 500);
        this.canvas(old.snapshot);
      }
      if ((old?.revision || 0) !== body.expectedRevision)
        throw new WorkspaceError(
          'Canvas đã đổi ở phiên khác. Bố cục đang mở được giữ nguyên; tải lại trước khi lưu.',
          409,
        );
      if (old?.snapshot.version === 1 && snapshot.version === 2)
        this.store.db
          .prepare('INSERT OR IGNORE INTO state(key,value) SELECT ?,value FROM state WHERE key=?')
          .run(this.prefix(workspaceId) + 'canvas:legacy:v1', key);
      const result = { revision: body.expectedRevision + 1, snapshot };
      this.write(key, result);
      return result;
    });
  }
}
