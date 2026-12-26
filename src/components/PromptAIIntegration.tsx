import React, { useEffect, useState } from 'react';
import type { AIIntegrationState, AIProviderConfig } from '../types';
import { request } from '../api';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';

const LOCAL = ['lmstudio', 'ollama'];
/** Provider keys and models. Keys are write-only: the server never sends a stored key back. */
export default function PromptAIIntegration() {
  const { L, say, adv } = useUi();
  const [state, setState] = useState<AIIntegrationState | null>(null);
  const [error, setError] = useState<Message>(''), [saved, setSaved] = useState(false), [busy, setBusy] = useState('');
  const [results, setResults] = useState<Record<string, { success: boolean; message: Message }>>({});
  useEffect(() => { request<AIIntegrationState>('/api/ai/state').then(setState, e => setError(toMessage(e))); }, []);
  function change(id: string, patch: Partial<AIProviderConfig>) {
    setSaved(false); setResults(({ [id]: _, ...rest }) => rest);
    setState(previous => previous && { ...previous, providers: { ...previous.providers, [id]: { ...previous.providers[id], ...patch } } });
  }
  async function save() {
    setBusy('save'); setError(''); setSaved(false);
    try { setState((await request<{ aiState: AIIntegrationState }>('/api/ai/state', { providers: state!.providers })).aiState); setSaved(true); }
    catch (e) { setError(toMessage(e)); } finally { setBusy(''); }
  }
  async function test(p: AIProviderConfig) {
    setBusy(p.id); setResults(({ [p.id]: _, ...rest }) => rest);
    let result: { success: boolean; message: Message };
    try { result = await request('/api/ai/test', { providerId: p.id, apiKey: p.apiKey, baseUrl: p.baseUrl, modelName: p.defaultModel }); }
    catch (e) { result = { success: false, message: toMessage(e) }; }
    setResults(previous => ({ ...previous, [p.id]: result })); setBusy('');
  }
  return <section className="box" aria-label={L('Kết nối AI', 'AI connection')}>
    <div className="head"><h2>{L('Kết nối AI', 'AI connection')}</h2>
      {saved && <span role="status">{L('Đã lưu kết nối.', 'Connection saved.')}</span>}
      <button type="button" className="go" disabled={!state || !!busy} onClick={() => void save()}>{L('Lưu kết nối', 'Save connection')}</button></div>
    <div className="pad">
      <p>{L('Chỉ cần khi nhờ model kiểm tra hoặc viết hộ. Soạn, so sánh và ghi nhật ký chạy được mà không cần key.', 'Needed only when a model audits or drafts for you. Writing, comparing and the changelog work without a key.')}</p>
      <p><small>{L('Key nằm trên máy này, trong file dữ liệu của app và chưa được mã hóa. Để trống ô key để giữ key đang có.', 'Keys stay on this computer in the app’s data file and are not encrypted. Leave a key box empty to keep the stored key.')}</small></p>
      {error && <p role="alert" className="note bad">{say(error)}</p>}
    </div>
    {state && Object.values(state.providers).map(p => {
      const result = results[p.id], needsKey = !LOCAL.includes(p.id);
      return <details key={p.id} id={`provider-card-${p.id}`}>
        <summary>{p.name} <span className={`tag ${p.enabled ? 'ok' : ''}`}>{p.enabled ? L('Đang bật', 'On') : L('Đang tắt', 'Off')}</span>
          {needsKey && <small>{p.hasApiKey ? L('đã có key', 'key stored') : L('chưa có key', 'no key')}</small>}</summary>
        <div className="fields">
          <label className="check"><input type="checkbox" checked={p.enabled} onChange={e => change(p.id, { enabled: e.target.checked })} />{L('Cho phép dùng', 'Allow use')}</label>
          {needsKey && <label>API key<input type="password" autoComplete="off" value={p.apiKey || ''} placeholder={p.hasApiKey ? L('Đã có key; để trống để giữ nguyên', 'Key stored; leave empty to keep it') : L('Chưa có key', 'No key yet')} onChange={e => change(p.id, { apiKey: e.target.value })} /></label>}
          <label>Model<input value={p.defaultModel} onChange={e => change(p.id, { defaultModel: e.target.value })} /></label>
          {(adv || !needsKey) && <label>{L('Địa chỉ kết nối', 'Base URL')}<input value={p.baseUrl} onChange={e => change(p.id, { baseUrl: e.target.value })} /></label>}
          <div><button type="button" disabled={!!busy || (needsKey && !p.apiKey && !p.hasApiKey)} onClick={() => void test(p)}>{busy === p.id ? L('Đang thử…', 'Trying…') : L('Thử kết nối', 'Test connection')}</button></div>
          {result && <p role={result.success ? 'status' : 'alert'} className={`note ${result.success ? '' : 'bad'}`}>{say(result.message)}</p>}
        </div></details>;
    })}
  </section>;
}
