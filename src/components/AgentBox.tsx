import React, { useEffect, useRef, useState } from 'react';
import { request } from '../api';
import { AGENTS, agent, efforts, instant } from '../agents';
import type { Family, Route } from '../agents';
import { isUsable } from './PromptAIIntegration';
import { contextLabel, fits, LOCAL_NAMES, LOCAL_PER_CALL, modelDetails, NOT_RUNNING } from '../local-ai';
import type { LocalServers } from '../local-ai';
import { setSettings, toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import type { AIIntegrationState } from '../types';

/** What the person chose: one provider, model and reasoning level, and how many differences go into one call. */
export interface Choice {
  provider: string;
  model: string;
  effort?: string;
  label: string;
  perCall: number;
}
export interface Usage {
  input: number;
  output: number;
  reasoning: number;
  calls: number;
}
export type Saved = {
  family?: Family | 'other' | 'local';
  route?: Route;
  model?: string;
  custom?: boolean;
  effort?: string;
  other?: string;
  server?: Server;
  perCall?: number;
};
type Server = keyof LocalServers;
const SERVERS: Server[] = ['ollama', 'lmstudio'];
const KEY = 'prompt-manager-agent';
export function readSaved(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
const LEVELS: Record<string, Pair> = {
  none: ['Không', 'None'],
  minimal: ['Tối thiểu', 'Minimal'],
  low: ['Thấp', 'Low'],
  medium: ['Vừa', 'Medium'],
  high: ['Cao', 'High'],
  xhigh: ['Rất cao', 'X-high'],
  max: ['Tối đa', 'Max'],
};
const ROUTES: Record<Route, Pair> = { cli: ['CLI', 'CLI'], api: ['API', 'API'] };
const short = (value: number, n: (v: number) => string) =>
  value >= 10000 ? `${n(Math.round(value / 1000))}k` : n(value);

/** Picks the agent. Simple mode: a tile, answered at the quickest level. Advanced: the route, the model, the reasoning level and the size of each call.
 * estimate is the input the next ask would send; used is what the last asks reported. cli: only the command-line tools, which can read a folder. */
export default function AgentBox({
  onChoice,
  estimate,
  calls,
  used,
  active,
  cli = false,
  children,
  preferences,
}: {
  preferences?: { saved: Saved; setSaved: React.Dispatch<React.SetStateAction<Saved>> };
  onChoice: (choice: Choice | null) => void;
  estimate?: number;
  calls: number;
  used?: Usage;
  active: boolean;
  cli?: boolean;
  children?: React.ReactNode;
}) {
  const { L, say, n, adv } = useUi();
  const [state, setState] = useState<AIIntegrationState | null>(null),
    [error, setError] = useState<Message>(''),
    [local, setLocal] = useState<LocalServers | null>(null);
  const [fallback, setFallback] = useState<Saved>(readSaved),
    loading = useRef(0),
    [again, setAgain] = useState(0);
  const { saved, setSaved } = preferences || { saved: fallback, setSaved: setFallback };
  useEffect(() => {
    // Also when coming back from Settings, where a provider may just have been connected.
    if (!active) return;
    const token = ++loading.current;
    request<AIIntegrationState>('/api/ai/state').then(
      s => {
        if (token === loading.current) setState(s);
      },
      e => {
        if (token === loading.current) setError(toMessage(e));
      },
    );
    // A model can be pulled or loaded at any time, so the list is asked again each time the box shows.
    if (!cli)
      request<LocalServers>('/api/ai/local-models').then(
        l => {
          if (token === loading.current) setLocal(l);
        },
        () => {
          if (token === loading.current) setLocal(null);
        },
      );
  }, [active, again]);
  const ready = (id: string) => !!state?.providers[id] && isUsable(state.providers[id]);
  const routes = (family: Family) =>
    ((cli ? ['cli'] : ['cli', 'api']) as Route[]).filter(route => ready(agent(family)[route]));
  const others = cli
    ? []
    : state
      ? Object.values(state.providers).filter(
          p => isUsable(p) && !SERVERS.includes(p.id as Server) && !AGENTS.some(a => a.cli === p.id || a.api === p.id),
        )
      : [];
  // Local servers that answer with at least one model. One that is not turned on in Settings can be turned on from here.
  const servers = cli || !local ? [] : SERVERS.filter(id => local[id]?.running && local[id].models.length),
    on = (id: Server) => !!state?.providers[id]?.enabled;
  const server = servers.find(id => id === saved.server) || servers.find(on) || servers[0];
  // The saved family if it still works, else the first that does.
  const family: Family | 'other' | 'local' | undefined =
    saved.family === 'local' && server
      ? 'local'
      : saved.family === 'other' && adv && others.length
        ? 'other'
        : saved.family && saved.family !== 'other' && saved.family !== 'local' && routes(saved.family).length
          ? saved.family
          : AGENTS.find(a => routes(a.family).length)?.family ||
            (server && on(server) ? 'local' : adv && others.length ? 'other' : undefined);
  let choice: Choice | null = null;
  const models = server ? local![server].models : [],
    picked =
      family === 'local'
        ? models.find(m => m.id === saved.model) ||
          models.find(m => m.id === state?.providers[server!]?.defaultModel) ||
          models[0]
        : undefined;
  if (family === 'local' && server && on(server) && picked)
    choice = {
      provider: server,
      model: picked.id,
      label: `${picked.id} · ${LOCAL_NAMES[server]}`,
      perCall: adv ? saved.perCall || LOCAL_PER_CALL : LOCAL_PER_CALL,
    };
  else if (family === 'other') {
    const p = others.find(o => o.id === saved.other) || others[0],
      model = adv && saved.model && saved.family === 'other' ? saved.model : p.defaultModel;
    choice = { provider: p.id, model, label: `${p.name} · ${model}`, perCall: adv ? saved.perCall || 20 : 20 };
  } else if (family && family !== 'local') {
    const a = agent(family),
      route = adv && saved.route && routes(family).includes(saved.route) ? saved.route : routes(family)[0],
      provider = a[route];
    const stored = state!.providers[provider].defaultModel,
      model = adv && saved.family === family && saved.model ? saved.model : stored;
    const levels = efforts(family, route, model),
      effort =
        adv && saved.family === family && saved.effort && levels.includes(saved.effort)
          ? saved.effort
          : instant(family, route, model);
    choice = {
      provider,
      model,
      effort,
      perCall: adv ? saved.perCall || 20 : 20,
      label: `${a.models.find(m => m.id === model)?.label || model} · ${state!.providers[provider].name}`,
    };
  }
  const key = choice && `${choice.provider} ${choice.model} ${choice.effort} ${choice.perCall}`;
  useEffect(() => {
    if (state) onChoice(choice);
  }, [key, !!state, onChoice]);
  function save(patch: Saved) {
    // The agent shown is the one the setting belongs to, also when it was picked for the person.
    const next = { ...saved, family, ...patch };
    setSaved(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* Not kept; the choice still applies now. */
    }
  }
  async function turnOn(id: Server) {
    try {
      await request('/api/ai/state', { providers: { [id]: { enabled: true } } });
      save({ family: 'local', server: id });
      setAgain(v => v + 1);
    } catch (e) {
      setError(toMessage(e));
    }
  }
  const pickFamily = (f: Family | 'other' | 'local') =>
    save(f === saved.family ? {} : { family: f, model: undefined, custom: false, effort: undefined, route: undefined });
  const a = family && family !== 'other' && family !== 'local' ? agent(family) : undefined,
    route = choice && a ? (a.cli === choice.provider ? 'cli' : 'api') : undefined;
  const levels = a && route && choice ? efforts(a.family, route, choice.model) : [],
    listed = !!a && !!choice && !saved.custom && a.models.some(m => m.id === choice.model);
  const each = estimate !== undefined && calls ? Math.ceil(estimate / calls) : undefined;
  const localFields = () =>
    !server ? null : (
      <div className="fields">
        {servers.length > 1 && (
          <div role="radiogroup" aria-label={L('Chạy bằng', 'Served by')} className="steps">
            {servers.map(id => (
              <button
                key={id}
                role="radio"
                aria-checked={server === id}
                onClick={() => save({ server: id, model: undefined })}
              >
                {LOCAL_NAMES[id]}
              </button>
            ))}
          </div>
        )}
        {!on(server) && (
          <p>
            {L(
              `${LOCAL_NAMES[server]} đang chạy nhưng chưa được bật trong app.`,
              `${LOCAL_NAMES[server]} is running but not turned on in the app.`,
            )}{' '}
            <button onClick={() => void turnOn(server)}>
              {L(`Bật ${LOCAL_NAMES[server]}`, `Turn on ${LOCAL_NAMES[server]}`)}
            </button>
          </p>
        )}
        <label>
          Model
          <select value={picked?.id || ''} onChange={e => save({ model: e.target.value })}>
            {models.map(m => (
              <option key={m.id} value={m.id}>
                {m.id}
                {modelDetails(m, n) ? ` · ${modelDetails(m, n)}` : ''}
              </option>
            ))}
          </select>
        </label>
        {adv && choice && (
          <label>
            {L(
              `Mỗi lần gọi: tối đa ${n(choice.perCall)} chỗ khác biệt`,
              `Each call: up to ${n(choice.perCall)} differences`,
            )}
            <input
              type="range"
              min={2}
              max={40}
              step={1}
              value={choice.perCall}
              onChange={e => save({ perCall: Number(e.target.value) })}
            />
          </label>
        )}
        <small>
          {L(
            'Chạy trên máy này: văn bản không rời khỏi máy khi địa chỉ là localhost. Mô hình nhỏ chậm hơn và dễ sai hơn agent lớn, nên mỗi lần gọi gửi ít chỗ hơn.',
            'Runs on this computer: the text stays here while the address is localhost. A small model is slower and errs more than a large agent, so each call sends fewer differences.',
          )}
        </small>
        {each !== undefined && !fits(each, picked?.context) && (
          <p role="alert" className="note bad">
            {L(
              `Mỗi lần gọi ≈ ${n(each)} token, cộng chỗ cho câu trả lời là quá ${contextLabel(picked!.context!, n)} token mô hình giữ được. Giảm số chỗ mỗi lần gọi khi bật Hiện chi tiết, hoặc chọn mô hình khác.`,
              `Each call is about ${n(each)} tokens, which with room for the answer is more than the ${contextLabel(picked!.context!, n)} tokens the model holds. Send fewer differences in each call with Show details enabled, or choose another model.`,
            )}
          </p>
        )}
      </div>
    );
  return (
    <aside className="agent" aria-label="Agent">
      <div className="tiles" role="radiogroup" aria-label={L('Agent trả lời', 'Agent to ask')}>
        {AGENTS.map(x => {
          const ok = routes(x.family),
            on = family === x.family;
          return (
            <button
              key={x.family}
              role="radio"
              aria-checked={on}
              disabled={!ok.length}
              data-family={x.family}
              onClick={() => pickFamily(x.family)}
            >
              <b>{x.name}</b>
              <small>
                {!state
                  ? '…'
                  : ok.length
                    ? ok.map(r => (r === 'cli' ? 'CLI' : 'API')).join(' · ')
                    : L('chưa kết nối', 'not connected')}
              </small>
            </button>
          );
        })}
        {!cli && (
          <button
            role="radio"
            aria-checked={family === 'local'}
            disabled={!servers.length}
            data-family="local"
            onClick={() => pickFamily('local')}
          >
            <b>{L('Trên máy', 'On this computer')}</b>
            <small>
              {!local
                ? '…'
                : servers.length
                  ? servers.map(id => LOCAL_NAMES[id]).join(' · ')
                  : SERVERS.some(id => local[id]?.running)
                    ? L('chưa có model', 'no model yet')
                    : say(NOT_RUNNING)}
            </small>
          </button>
        )}
        {adv && others.length > 0 && (
          <button role="radio" aria-checked={family === 'other'} onClick={() => pickFamily('other')}>
            <b>{L('Khác', 'Other')}</b>
            <small>{n(others.length)}</small>
          </button>
        )}
      </div>
      {!family && state && (
        <p>
          {cli
            ? L(
                'Test hành vi cần Claude Code, Codex CLI hoặc Antigravity đã cài và đã bật trong Cài đặt. API không đọc được thư mục nên không dùng ở đây.',
                'Behaviour tests need an installed Claude Code, Codex CLI or Antigravity, turned on in Settings. An API cannot read a folder, so it is not used here.',
              )
            : L(
                'Chưa kết nối agent nào. Bật Claude Code, Codex hoặc Antigravity đã cài, hoặc thêm API key, trong Cài đặt; hoặc mở Ollama hay LM Studio có sẵn một model.',
                'No agent is connected. Turn on an installed Claude Code, Codex or Antigravity, or add an API key, in Settings; or open Ollama or LM Studio with a model.',
              )}
          <button onClick={() => setSettings({ tab: 'set' })}>{L('Mở Cài đặt', 'Open Settings')}</button>
        </p>
      )}
      {family === 'local' && localFields()}
      {choice && !adv && family !== 'local' && (
        <p className="pick">
          <b>{choice.label}</b>
          <small>
            {choice.effort
              ? L('Instant: mức suy nghĩ thấp nhất, nhanh nhất', 'Instant: the lowest, quickest reasoning level')
              : L(
                  'Mô hình bạn tự nhập: không gửi mức suy nghĩ, vì mô hình cũ có thể từ chối.',
                  'A model you typed: no reasoning level is sent, since an older model may refuse one.',
                )}
          </small>
        </p>
      )}
      {choice && adv && family !== 'local' && (
        <div className="fields">
          {a && !cli && (
            <div role="radiogroup" aria-label={L('Cách gọi', 'How to call')} className="steps">
              {(['cli', 'api'] as Route[]).map(r => (
                <button
                  key={r}
                  role="radio"
                  aria-checked={route === r}
                  disabled={!routes(a.family).includes(r)}
                  onClick={() => save({ route: r, model: undefined, custom: false, effort: undefined })}
                >
                  {say(ROUTES[r])}
                </button>
              ))}
            </div>
          )}
          {family === 'other' && others.length > 1 && (
            <label>
              Provider
              <select value={choice.provider} onChange={e => save({ other: e.target.value, model: undefined })}>
                {others.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Model
            {a && (
              <select
                value={listed ? choice.model : ''}
                onChange={e =>
                  save(e.target.value ? { model: e.target.value, custom: false, effort: undefined } : { custom: true })
                }
              >
                {a.models.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                <option value="">{L('Model khác…', 'Another model…')}</option>
              </select>
            )}
            {!listed && (
              <input
                aria-label={L('Tên model', 'Model name')}
                value={choice.model}
                onChange={e => save({ model: e.target.value })}
              />
            )}
          </label>
          {levels.length > 0 && (
            <div>
              <span id="agent-level">{L('Mức suy nghĩ (reasoning)', 'Reasoning level')}</span>
              <div role="radiogroup" aria-labelledby="agent-level" className="steps">
                {levels.map(level => (
                  <button
                    key={level}
                    role="radio"
                    aria-checked={choice!.effort === level}
                    onClick={() => save({ effort: level })}
                  >
                    {say(LEVELS[level])}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!cli && (
            <label>
              {L(
                `Mỗi lần gọi: tối đa ${n(choice.perCall)} chỗ khác biệt`,
                `Each call: up to ${n(choice.perCall)} differences`,
              )}
              <input
                type="range"
                min={5}
                max={40}
                step={5}
                value={choice.perCall}
                onChange={e => save({ perCall: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
      )}
      {choice && (
        <dl className="tokens" aria-label={L('Bộ đếm token', 'Token counter')}>
          {picked?.context && (
            <div>
              <dt>{L('Ngữ cảnh', 'Context')}</dt>
              <dd>
                {contextLabel(picked.context, n)} <small>{L('token của mô hình', 'tokens the model holds')}</small>
              </dd>
            </div>
          )}
          {!cli && (
            <div>
              <dt>{L('Lần hỏi tới', 'Next ask')}</dt>
              <dd>
                {estimate === undefined ? '…' : `≈ ${short(estimate, n)}`}{' '}
                <small>
                  {L(`token vào, ${n(calls)} lần gọi`, `input tokens, ${n(calls)} ${calls === 1 ? 'call' : 'calls'}`)}
                </small>
              </dd>
            </div>
          )}
          {used && used.calls > 0 && (
            <div>
              <dt>{L('Đã dùng', 'Used')}</dt>
              <dd>
                {short(used.input, n)} <small>{L('vào', 'in')}</small> · {short(used.output, n)}{' '}
                <small>{L('ra', 'out')}</small>
                {used.reasoning > 0 && (
                  <>
                    {' '}
                    · {short(used.reasoning, n)} <small>reasoning</small>
                  </>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}
      {error && (
        <p role="alert" className="note bad">
          {say(error)}
        </p>
      )}
      {children}
    </aside>
  );
}
