import { useSyncExternalStore } from 'react';
import { api } from './api';
import { translate } from './messages';
import { PERMISSION_TEXT, PLUGIN_LIMITS, textOf } from './plugin-types';
import type { Permission, PluginInfo, Point } from './plugin-types';
import type { DocumentComparison } from './workspace-types';

/** What the app shows right now, published by the parts that own it. Plugins only ever see it through the bridge, as far as they were allowed. */
export type PluginContext = {
  file?: { path: string; kind: string; text: string; saved: boolean; write: (text: string) => void };
  comparison?: DocumentComparison;
  lang: 'vi' | 'en';
};
let context: PluginContext = { lang: 'vi' };
const watchers = new Set<() => void>(),
  frames = new Set<Bridge>();
export function setPluginContext(patch: Partial<PluginContext>) {
  const before = context;
  context = { ...context, ...patch };
  for (const bridge of frames) {
    if ('file' in patch && (before.file?.path !== context.file?.path || before.file?.text !== context.file?.text))
      bridge.emit('file', { changed: true });
    if ('comparison' in patch && before.comparison !== context.comparison) bridge.emit('comparison', { changed: true });
    if (patch.lang && patch.lang !== before.lang) bridge.emit('lang', { lang: context.lang });
  }
  watchers.forEach(w => w());
}
export const usePluginContext = () =>
  useSyncExternalStore(
    w => {
      watchers.add(w);
      return () => watchers.delete(w);
    },
    () => context,
  );

/** The installed plugins, shared by every part of the page and read again after a change in Settings. */
let plugins: PluginInfo[] = [],
  sample: string | undefined,
  loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
export function reloadPlugins() {
  loading = api<{ plugins: PluginInfo[]; sample?: string }>('/plugins').then(
    r => {
      plugins = r.plugins;
      sample = r.sample;
      listeners.forEach(l => l());
    },
    () => {
      /* Shown in Settings when asked there. */
    },
  );
  return loading;
}
export function usePlugins() {
  const list = useSyncExternalStore(
    l => {
      listeners.add(l);
      if (!loading) void reloadPlugins();
      return () => listeners.delete(l);
    },
    () => plugins,
  );
  return { plugins: list, sample };
}

const sizeOf = (value: unknown) => {
  try {
    return JSON.stringify(value)?.length ?? 0;
  } catch {
    return Infinity;
  }
};
class Refused extends Error {}
/** Errors go back to the plugin in the language the app shows. */
const t = (vi: string, en: string) => (context.lang === 'en' ? en : vi);
const ask = (permission: Permission) =>
  new Refused(
    t(
      `Plugin chưa được cho quyền: ${PERMISSION_TEXT[permission].name[0]}.`,
      `The plugin has not been given the permission: ${PERMISSION_TEXT[permission].name[1]}.`,
    ),
  );
const comparisonView = (c: DocumentComparison) => ({
  a: {
    path: c.left.relativePath,
    text: c.rows
      .filter(r => r.oldText !== undefined)
      .map(r => r.oldText)
      .join('\n'),
  },
  b: {
    path: c.right.relativePath,
    text: c.rows
      .filter(r => r.newText !== undefined)
      .map(r => r.newText)
      .join('\n'),
  },
  changes: c.rows
    .filter(r => r.type !== 'unchanged')
    .map(r => ({ type: r.type, oldLine: r.oldLine, newLine: r.newLine, oldText: r.oldText, newText: r.newText })),
});

/**
 * One sandboxed frame and the page's side of its messages. A message counts only if it comes from this frame's own window;
 * every request is checked against what the person allowed at the moment it arrives.
 */
export class Bridge {
  private next = 0;
  private waiting = new Map<number, [(v: any) => void, (e: Error) => void]>();
  private listener: (e: MessageEvent) => void;
  constructor(
    readonly frame: HTMLIFrameElement,
    private plugin: PluginInfo,
    private point: Point | 'worker',
    private height?: (px: number) => void,
    private notice?: (text: string) => void,
  ) {
    this.listener = e => {
      if (e.source === this.frame.contentWindow && e.source) void this.receive(e.data);
    };
    window.addEventListener('message', this.listener);
    frames.add(this);
  }
  close() {
    window.removeEventListener('message', this.listener);
    frames.delete(this);
    for (const [, no] of this.waiting.values()) no(new Error('closed'));
    this.waiting.clear();
  }
  private post(message: unknown) {
    this.frame.contentWindow?.postMessage(message, '*');
  }
  emit(name: string, data: unknown) {
    this.post({ pm: 'event', name, data });
  }
  /** Asks the plugin to do its part, such as a check; it has a few seconds. */
  request<T>(method: string, params: unknown, wait = 8000): Promise<T> {
    return new Promise((ok, no) => {
      const id = ++this.next,
        timer = setTimeout(() => {
          this.waiting.delete(id);
          no(new Error(t('Plugin không trả lời kịp.', 'The plugin did not answer in time.')));
        }, wait);
      this.waiting.set(id, [
        v => {
          clearTimeout(timer);
          ok(v);
        },
        e => {
          clearTimeout(timer);
          no(e);
        },
      ]);
      this.post({ pm: 'call', id, method, params });
    });
  }
  private need(permission: Permission) {
    if (!this.plugin.granted.includes(permission)) throw ask(permission);
  }
  private async receive(message: any) {
    if (!message || typeof message !== 'object') return;
    if (message.pm === 'reply' && this.waiting.has(message.id)) {
      const [ok, no] = this.waiting.get(message.id)!;
      this.waiting.delete(message.id);
      if (typeof message.error === 'string') no(new Error(message.error.slice(0, 300)));
      else if (sizeOf(message.result) > PLUGIN_LIMITS.text)
        no(new Error(t('Plugin trả về quá nhiều dữ liệu.', 'The plugin returned too much data.')));
      else ok(message.result);
      return;
    }
    if (message.pm !== 'call' || typeof message.id !== 'number' || typeof message.method !== 'string') return;
    try {
      this.post({ pm: 'reply', id: message.id, result: await this.answer(message.method, message.params) });
    } catch (e) {
      this.post({
        pm: 'reply',
        id: message.id,
        error: translate(e instanceof Error ? e.message : String(e), context.lang),
      });
    }
  }
  private async answer(method: string, params: any) {
    const id = this.plugin.manifest.id;
    if (sizeOf(params) > PLUGIN_LIMITS.text)
      throw new Error(t('Yêu cầu của plugin quá lớn.', 'The plugin request is too large.'));
    switch (method) {
      case 'app.context':
        return {
          lang: context.lang,
          point: this.point,
          granted: this.plugin.granted,
          version: this.plugin.manifest.version,
        };
      case 'ui.height':
        if (typeof params?.px === 'number') this.height?.(Math.max(60, Math.min(1600, Math.round(params.px))));
        return { ok: true };
      case 'file.read': {
        this.need('file.read');
        const f = context.file;
        return f ? { path: f.path, kind: f.kind, text: f.text, saved: f.saved } : null;
      }
      case 'draft.write': {
        this.need('draft.write');
        // A hidden frame has nowhere to say what it changed, so only a frame the person sees may change the draft.
        if (this.point === 'worker')
          throw new Error(
            t(
              'Phần soát và xuất của plugin không được sửa bản nháp.',
              "A plugin's checks and exports may not change the draft.",
            ),
          );
        if (typeof params?.text !== 'string' || typeof params?.path !== 'string')
          throw new Error(
            t(
              'draft.write cần text và path của file đã đọc.',
              'draft.write needs text and the path of the file it read.',
            ),
          );
        if (!context.file) throw new Error(t('Chưa mở file nào.', 'No file is open.'));
        // The file may have changed since the plugin read it; its text belongs to that file only.
        if (params.path !== context.file.path)
          throw new Error(
            t(
              'File đang mở đã đổi; đọc lại file rồi thử lại.',
              'The open file changed; read the file again and try again.',
            ),
          );
        context.file.write(params.text);
        this.notice?.(textOf(this.plugin.manifest.name, context.lang));
        return { ok: true };
      }
      case 'compare.read':
        this.need('compare.read');
        return context.comparison ? comparisonView(context.comparison) : null;
      case 'ai.call':
        this.need('ai');
        if (typeof params?.text !== 'string' || !params.text.trim())
          throw new Error(t('ai.call cần text.', 'ai.call needs text.'));
        return api(`/plugins/${id}/ai`, { text: params.text });
      case 'storage.get': {
        this.need('storage');
        const data = await api<Record<string, unknown>>(`/plugins/${id}/data`),
          key = String(params?.key);
        return Object.hasOwn(data, key) ? data[key] : null;
      }
      case 'storage.all':
        this.need('storage');
        return api(`/plugins/${id}/data`);
      case 'storage.set':
        this.need('storage');
        return api(`/plugins/${id}/data`, { key: params?.key, value: params?.value }, 'PUT');
      default:
        throw new Error(t(`Không có lệnh ${method.slice(0, 60)}.`, `There is no command ${method.slice(0, 60)}.`));
    }
  }
}

/** A new source or a change in what it may do starts the plugin again, so it never runs on stale permissions. */
export const frameUrl = (p: PluginInfo, point: Point | 'worker') =>
  `/api/local/plugins/${p.manifest.id}/frame?point=${point}&v=${p.hash.slice(0, 12)}${p.granted.length ? `&g=${p.granted.join(',')}` : ''}`;
/** sandbox without allow-same-origin: the frame has an origin of its own, and no popups, forms or top navigation. */
export const SANDBOX = 'allow-scripts';

/** Hidden frames that answer the check and export points, one per plugin, kept while its source stays the same. */
const workers = new Map<string, { hash: string; ready: Promise<Bridge> }>();
export function worker(p: PluginInfo): Promise<Bridge> {
  const known = workers.get(p.manifest.id);
  if (known && known.hash === p.hash + p.granted.join()) return known.ready;
  known?.ready.then(
    b => {
      b.close();
      b.frame.remove();
    },
    () => undefined,
  );
  const ready = new Promise<Bridge>((ok, no) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', SANDBOX);
    frame.hidden = true;
    frame.title = `plugin ${p.manifest.id}`;
    frame.dataset.plugin = p.manifest.id;
    const bridge = new Bridge(frame, p, 'worker');
    frame.addEventListener('load', () => ok(bridge), { once: true });
    frame.addEventListener('error', () => no(new Error('load')), { once: true });
    frame.src = frameUrl(p, 'worker');
    document.body.appendChild(frame);
  });
  workers.set(p.manifest.id, { hash: p.hash + p.granted.join(), ready });
  return ready;
}
export function dropWorkers(keep: PluginInfo[]) {
  for (const [id, w] of workers)
    if (!keep.some(p => p.manifest.id === id && p.enabled)) {
      void w.ready.then(
        b => {
          b.close();
          document.querySelector(`iframe[data-plugin="${id}"]`)?.remove();
        },
        () => undefined,
      );
      workers.delete(id);
    }
}
