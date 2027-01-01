import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { manifestProblem, PERMISSIONS, PLUGIN_LIMITS, safeExportPath } from '../src/plugin-types';
import type { Manifest, Permission, PluginInfo } from '../src/plugin-types';
import { WorkspaceError } from './workspace';

type State = {
  installedAt: string;
  hash: string;
  size: number;
  enabled: boolean;
  granted: Permission[];
  ai?: { provider: string; model: string };
  data: Record<string, unknown>;
};
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * A frame from this server, for one plugin. The sandbox gives it an origin of its own, so it reaches neither the app's page, storage nor this server;
 * the policy lets it load nothing from anywhere. All it can do is post messages to the page, which answers only what the person allowed.
 */
export const FRAME_POLICY =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; manifest-src 'none'";
/** The small library each plugin gets as window.pm: call the app, answer the app, listen for its events. */
export const SDK = `(() => {
  const waiting = new Map(), handlers = Object.create(null), listeners = Object.create(null); let next = 0;
  addEventListener('message', e => {
    if (e.source !== parent) return; const m = e.data; if (!m || typeof m !== 'object') return;
    if (m.pm === 'reply' && waiting.has(m.id)) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error)) : ok(m.result); }
    else if (m.pm === 'call') Promise.resolve().then(() => { const h = handlers[m.method]; if (!h) throw new Error('No handler for ' + m.method); return h(m.params); })
      .then(result => parent.postMessage({ pm: 'reply', id: m.id, result }, '*'), error => parent.postMessage({ pm: 'reply', id: m.id, error: String(error && error.message || error) }, '*'));
    else if (m.pm === 'event') (listeners[m.name] || []).forEach(f => { try { f(m.data); } catch (error) { console.error(error); } });
  });
  window.pm = Object.freeze({
    call: (method, params) => new Promise((ok, no) => { const id = ++next; waiting.set(id, [ok, no]); parent.postMessage({ pm: 'call', id, method, params }, '*'); }),
    handle: (name, fn) => { handlers[name] = fn; },
    on: (name, fn) => { (listeners[name] = listeners[name] || []).push(fn); },
  });
})();`;

/** Plugins live in the app's data folder, one folder each: plugin.json, the entry file as installed, and state.json with what the person allowed. */
export class PluginStore {
  readonly root: string;
  constructor(directory: string) {
    this.root = path.join(directory, 'plugins');
  }
  private folder(id: string) {
    if (typeof id !== 'string' || !ID.test(id)) throw new WorkspaceError('Không tìm thấy plugin.', 404);
    return path.join(this.root, id);
  }
  private state(id: string): State {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.folder(id), 'state.json'), 'utf8'));
    } catch {
      throw new WorkspaceError('Không tìm thấy plugin.', 404);
    }
  }
  private manifest(id: string): Manifest {
    return JSON.parse(fs.readFileSync(path.join(this.folder(id), 'plugin.json'), 'utf8'));
  }
  private save(id: string, state: State) {
    const file = path.join(this.folder(id), 'state.json'),
      temporary = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(state));
    fs.renameSync(temporary, file);
  }
  private info(id: string): PluginInfo {
    const { data: _data, ...state } = this.state(id);
    return {
      manifest: this.manifest(id),
      hash: state.hash,
      size: state.size,
      installedAt: state.installedAt,
      enabled: state.enabled,
      granted: state.granted,
      ai: state.ai,
    };
  }
  list(): PluginInfo[] {
    if (!fs.existsSync(this.root)) return [];
    // A folder left half written is skipped rather than hiding every other plugin; adding the plugin again repairs it.
    return fs
      .readdirSync(this.root)
      .filter(id => ID.test(id) && fs.existsSync(path.join(this.root, id, 'state.json')))
      .sort()
      .flatMap(id => {
        try {
          return [this.info(id)];
        } catch {
          return [];
        }
      });
  }
  /** Reads a plugin folder and keeps a copy. A changed plugin comes back off and with nothing allowed, so the person looks at it again. */
  install(folder: unknown): PluginInfo {
    if (typeof folder !== 'string' || !path.isAbsolute(folder))
      throw new WorkspaceError('Cần đường dẫn thư mục tuyệt đối.');
    const read = (name: string, max: number) => {
      const file = path.join(folder, name);
      let stat: fs.Stats;
      try {
        stat = fs.lstatSync(file);
      } catch {
        throw new WorkspaceError(`Thư mục plugin thiếu ${name}.`);
      }
      if (!stat.isFile()) throw new WorkspaceError(`Thư mục plugin thiếu ${name}.`);
      if (stat.size > max) throw new WorkspaceError(`${name} lớn hơn ${Math.round(max / 1024)} KB.`);
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes('\uFFFD')) throw new WorkspaceError(`${name} không phải văn bản UTF-8.`);
      return text;
    };
    const raw = read('plugin.json', 64 * 1024);
    let manifest: any;
    try {
      manifest = JSON.parse(raw);
    } catch {
      throw new WorkspaceError('plugin.json không phải JSON hợp lệ.');
    }
    const problem = manifestProblem(manifest);
    if (problem) throw new WorkspaceError(problem[0]);
    const entry = read(manifest.entry, PLUGIN_LIMITS.entry),
      hash = createHash('sha256').update(raw).update('\0').update(entry).digest('hex');
    const target = this.folder(manifest.id);
    let before: State | undefined;
    try {
      before = this.state(manifest.id);
    } catch {
      /* A new plugin. */
    }
    if (before?.hash === hash) return this.info(manifest.id);
    // Any other source may hide behind the same id, so nothing of the old plugin is kept: not its permissions, not its data.
    // It is turned off before a file changes, so a stop half way leaves a plugin that is off, never new code under old permissions.
    const state: State = {
      installedAt: new Date().toISOString(),
      hash,
      size: Buffer.byteLength(raw) + Buffer.byteLength(entry),
      enabled: false,
      granted: [],
      data: {},
    };
    fs.mkdirSync(target, { recursive: true });
    if (before) this.save(manifest.id, { ...state, hash: '' });
    fs.writeFileSync(path.join(target, 'plugin.json'), raw);
    fs.writeFileSync(path.join(target, manifest.entry), entry);
    for (const old of fs.readdirSync(target))
      if (!['state.json', 'plugin.json', manifest.entry].includes(old))
        fs.rmSync(path.join(target, old), { force: true });
    this.save(manifest.id, state);
    return this.info(manifest.id);
  }
  source(id: string) {
    this.state(id);
    const manifest = this.manifest(id);
    return {
      manifest: fs.readFileSync(path.join(this.folder(id), 'plugin.json'), 'utf8'),
      entry: fs.readFileSync(path.join(this.folder(id), manifest.entry), 'utf8'),
    };
  }
  /** Turns a plugin on or off, and sets what it may do. Only permissions its manifest asks for can be given. */
  patch(id: string, body: any): PluginInfo {
    const state = this.state(id),
      manifest = this.manifest(id);
    if (body?.enabled !== undefined) {
      if (typeof body.enabled !== 'boolean') throw new WorkspaceError('Giá trị bật/tắt không hợp lệ.');
      state.enabled = body.enabled;
    }
    if (body?.granted !== undefined) {
      if (
        !Array.isArray(body.granted) ||
        body.granted.some(
          (p: unknown) => !PERMISSIONS.includes(p as Permission) || !manifest.permissions.includes(p as Permission),
        )
      )
        throw new WorkspaceError('Plugin không xin quyền này.');
      state.granted = PERMISSIONS.filter(p => body.granted.includes(p));
    }
    if (body?.ai !== undefined) {
      if (
        body.ai !== null &&
        (typeof body.ai?.provider !== 'string' ||
          typeof body.ai?.model !== 'string' ||
          !body.ai.provider ||
          !body.ai.model)
      )
        throw new WorkspaceError('Chọn AI cho plugin không hợp lệ.');
      state.ai = body.ai || undefined;
    }
    this.save(id, state);
    return this.info(id);
  }
  remove(id: string) {
    this.state(id);
    fs.rmSync(this.folder(id), { recursive: true, force: true });
    return { removed: id };
  }
  /** Fails unless the plugin is on and was given the permission. */
  allowed(id: string, permission?: Permission) {
    const state = this.state(id);
    if (!state.enabled) throw new WorkspaceError('Plugin đang tắt.', 403);
    if (permission && !state.granted.includes(permission))
      throw new WorkspaceError('Plugin chưa được cho quyền này.', 403);
    return state;
  }
  data(id: string) {
    return this.allowed(id, 'storage').data;
  }
  setData(id: string, key: unknown, value: unknown) {
    const state = this.allowed(id, 'storage');
    if (typeof key !== 'string' || !key || key.length > 200) throw new WorkspaceError('Khóa dữ liệu không hợp lệ.');
    if (key === '__proto__') throw new WorkspaceError('Khóa dữ liệu không hợp lệ.');
    if (value === null || value === undefined) delete state.data[key];
    else state.data[key] = value;
    if (Buffer.byteLength(JSON.stringify(state.data)) > PLUGIN_LIMITS.data)
      throw new WorkspaceError('Plugin đã dùng hết 1 MB dữ liệu riêng.', 413);
    this.save(id, state);
    return { ok: true };
  }
  /** The page of a plugin that is on, with its library first. */
  frame(id: string) {
    this.allowed(id);
    const manifest = this.manifest(id),
      entry = fs.readFileSync(path.join(this.folder(id), manifest.entry), 'utf8');
    return `<!doctype html><meta charset="utf-8"><script>${SDK}</script>\n${entry}`;
  }
  /** The file a plugin's export point writes, with {name} filled in. */
  exportPath(id: string, name: string) {
    this.allowed(id, 'file.read');
    const template = this.manifest(id).contributes.export?.path;
    if (!template) throw new WorkspaceError('Plugin không có định dạng xuất.');
    if (template.includes('{name}') && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64))
      throw new WorkspaceError('Tên chỉ dùng chữ thường không dấu, số và dấu gạch ngang, tối đa 64 ký tự.');
    const filled = template.replace(/\{name\}/g, name);
    if (!safeExportPath(filled)) throw new WorkspaceError('Đường dẫn xuất của plugin không hợp lệ.');
    return filled;
  }
}
