import React, { useEffect, useState } from 'react';
import { api, request } from '../api';
import { dropWorkers, reloadPlugins, usePlugins } from '../plugin-host';
import { PERMISSION_TEXT, POINT_TEXT, textOf } from '../plugin-types';
import type { Permission, PluginInfo, Point } from '../plugin-types';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { AIIntegrationState } from '../types';
import { isUsable } from './PromptAIIntegration';

/** Add, look at, allow and remove plugins. A plugin starts off, with nothing allowed, and its source is one click away. */
export default function PluginSettings() {
  const { L, say, lang, when, n } = useUi();
  const { plugins, sample } = usePlugins();
  const [folder, setFolder] = useState(''),
    [error, setError] = useState<Message>(''),
    [note, setNote] = useState<Message>(''),
    [busy, setBusy] = useState(false);
  const [source, setSource] = useState<{ id: string; manifest: string; entry: string } | null>(null),
    [ai, setAi] = useState<AIIntegrationState | null>(null);
  useEffect(() => {
    void reloadPlugins();
    request<AIIntegrationState>('/api/ai/state').then(setAi, () => undefined);
  }, []);
  useEffect(() => dropWorkers(plugins), [plugins]);
  async function act(work: () => Promise<unknown>, done?: Message) {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await work();
      await reloadPlugins();
      if (done) setNote(done);
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const install = (from: string) =>
    act(async () => {
      const p = await api<PluginInfo>('/plugins', { folder: from });
      setNote([
        `Đã thêm ${textOf(p.manifest.name, 'vi')}. Plugin đang tắt: xem mã nguồn và quyền rồi mới bật.`,
        `${textOf(p.manifest.name, 'en')} was added. It is off: look at its source and permissions before turning it on.`,
      ]);
    });
  const patch = (p: PluginInfo, body: unknown) => act(() => api(`/plugins/${p.manifest.id}`, body, 'PATCH'));
  const usable = ai ? Object.values(ai.providers).filter(isUsable) : [];
  const choose = window.promptManagerDesktop && (
    <button
      type="button"
      onClick={async () => {
        const picked = await window.promptManagerDesktop!.chooseWorkspace();
        if (picked) setFolder(picked);
      }}
    >
      {L('Chọn thư mục…', 'Choose a folder…')}
    </button>
  );
  return (
    <section className="box pad plugins" aria-label="Plugin">
      <h2>Plugin</h2>
      <p>
        {L(
          'Mỗi plugin chạy trong một khung cách ly: không đọc được file, mạng hay phần còn lại của app. Nó chỉ xin app những việc bạn cho phép bên dưới, từng quyền một. Plugin mới thêm luôn tắt.',
          'Each plugin runs in an isolated frame: it cannot reach files, the network or the rest of the app. It can only ask the app for what you allow below, one permission at a time. A new plugin is always off.',
        )}
      </p>
      <form
        className="row"
        onSubmit={e => {
          e.preventDefault();
          void install(folder.trim());
        }}
      >
        <input
          aria-label={L('Thư mục plugin', 'Plugin folder')}
          placeholder={L('Dán đường dẫn thư mục có plugin.json', 'Paste the path of a folder with plugin.json')}
          value={folder}
          onChange={e => setFolder(e.target.value)}
          style={{ flex: 1 }}
        />
        {choose}
        <button disabled={busy || !folder.trim()}>{L('Thêm plugin', 'Add plugin')}</button>
        {sample && !plugins.some(p => p.manifest.id === 'outline-check') && (
          <button type="button" disabled={busy} onClick={() => void install(sample)}>
            {L('Thêm plugin mẫu', 'Add the sample plugin')}
          </button>
        )}
      </form>
      {note && (
        <p role="status" className="note">
          {say(note)}
        </p>
      )}
      {error && (
        <p role="alert" className="note bad">
          {say(error)}
        </p>
      )}
      {!plugins.length && (
        <p className="soft">
          {L(
            'Chưa có plugin nào. Hướng dẫn viết plugin nằm trong docs/PLUGINS.md.',
            'No plugin yet. How to write one is in docs/PLUGINS.md.',
          )}
        </p>
      )}
      {plugins.map(p => {
        const name = textOf(p.manifest.name, lang);
        return (
          <article key={p.manifest.id} className="plugin" aria-label={name} data-enabled={p.enabled}>
            <header className="row">
              <div style={{ flex: 1 }}>
                <b>{name}</b>{' '}
                <small>
                  {p.manifest.version}
                  {p.manifest.author ? ` · ${p.manifest.author}` : ''} · {p.manifest.id}
                </small>
                {p.manifest.description && <p>{textOf(p.manifest.description, lang)}</p>}
                <small className="line">
                  {L('Cài lúc', 'Installed')} {when(p.installedAt)} · {n(Math.ceil(p.size / 1024))} KB · SHA-256{' '}
                  {p.hash.slice(0, 12)}
                </small>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  role="switch"
                  checked={p.enabled}
                  disabled={busy}
                  onChange={e => void patch(p, { enabled: e.target.checked })}
                  aria-label={L(`Bật ${name}`, `Turn on ${name}`)}
                />
                {p.enabled ? L('Đang bật', 'On') : L('Đang tắt', 'Off')}
              </label>
            </header>
            <p>
              <small>
                {L('Hiện ở:', 'Shows as:')}{' '}
                {(Object.keys(p.manifest.contributes) as Point[]).map(point => say(POINT_TEXT[point])).join(' · ')}
              </small>
            </p>
            {p.manifest.permissions.length ? (
              <fieldset>
                <legend>{L('Quyền plugin xin', 'Permissions it asks for')}</legend>
                {p.manifest.permissions.map((permission: Permission) => (
                  <label key={permission}>
                    <input
                      type="checkbox"
                      checked={p.granted.includes(permission)}
                      disabled={busy}
                      onChange={e =>
                        void patch(p, {
                          granted: e.target.checked
                            ? [...p.granted, permission]
                            : p.granted.filter(g => g !== permission),
                        })
                      }
                    />
                    <span>
                      <b>{say(PERMISSION_TEXT[permission].name)}</b>{' '}
                      <small>{say(PERMISSION_TEXT[permission].means)}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <p>
                <small>{L('Plugin này không xin quyền nào.', 'This plugin asks for no permission.')}</small>
              </p>
            )}
            {p.granted.includes('ai') && (
              <label>
                {L('AI plugin được gọi', 'The AI it may call')}
                <select
                  aria-label={L(`AI cho ${name}`, `AI for ${name}`)}
                  value={p.ai ? `${p.ai.provider}|${p.ai.model}` : ''}
                  onChange={e => {
                    const [provider, model] = e.target.value.split('|');
                    void patch(p, { ai: provider ? { provider, model } : null });
                  }}
                >
                  <option value="">{L('Chưa chọn', 'Not chosen')}</option>
                  {usable.map(u => (
                    <option key={u.id} value={`${u.id}|${u.defaultModel}`}>
                      {u.name} · {u.defaultModel}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="row">
              <button
                type="button"
                aria-pressed={source?.id === p.manifest.id}
                onClick={() =>
                  void (source?.id === p.manifest.id
                    ? setSource(null)
                    : api<{ manifest: string; entry: string }>(`/plugins/${p.manifest.id}/source`).then(
                        s => setSource({ id: p.manifest.id, ...s }),
                        e => setError(toMessage(e)),
                      ))
                }
              >
                {L('Xem mã nguồn', 'View source')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (confirm(L(`Gỡ ${name} và dữ liệu riêng của nó?`, `Remove ${name} and its own data?`)))
                    void act(
                      () => api(`/plugins/${p.manifest.id}`, {}, 'DELETE'),
                      [`Đã gỡ ${name}.`, `${name} was removed.`],
                    );
                }}
              >
                {L('Gỡ', 'Remove')}
              </button>
            </div>
            {source?.id === p.manifest.id && (
              <div className="source">
                <small>plugin.json</small>
                <pre aria-label={L('Mã nguồn plugin.json', 'Source of plugin.json')}>{source.manifest}</pre>
                <small>{p.manifest.entry}</small>
                <pre aria-label={L('Mã nguồn plugin', 'Plugin source')}>{source.entry}</pre>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}
