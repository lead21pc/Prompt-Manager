import React, { useEffect, useState } from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import type { TrialConfigInput, TrialManifest } from '../trial-types';
import type { BehaviorCall } from '../agent-tests';
import { TEST_LIMITS } from '../agent-tests';
import { runDone, runOrder } from '../sessions/trial-session';
import { PLATFORMS } from '../instruction-platforms';
import { request } from '../api';
import { isUsable } from './PromptAIIntegration';
import type { AIIntegrationState, AIProviderConfig } from '../types';
import '../trial.css';

function Status() {
  const { active, L, say, trialModel: m } = useWorkspaceSession();
  return (
    <>
      {!active ? (
        <p>
          {L(
            'Đăng ký hoặc chọn workspace để lưu cấu hình và tình huống.',
            'Register or select a workspace to save configurations and scenarios.',
          )}
        </p>
      ) : m.loading ? (
        <p role="status">{L('Đang đọc cấu hình và tình huống…', 'Reading configurations and scenarios\u2026')}</p>
      ) : null}
      {m.error && <p role="alert">{say(m.error)}</p>}
      {m.notice && <p role="status">{say(m.notice)}</p>}
      <button disabled={!active || m.busy || m.configDirty || m.scenarioDirty} onClick={m.reload}>
        {L('Tải lại cấu hình và tình huống', 'Reload configurations and scenarios')}
      </button>
      {(m.configDirty || m.scenarioDirty) && (
        <small>
          {L(
            'Có nội dung chưa lưu. Đóng hoặc tách node vẫn giữ nội dung trong phiên; cần lưu trước khi thoát ứng dụng.',
            'There are unsaved edits. Closing or detaching a node keeps them in this session; save before exiting the app.',
          )}
        </small>
      )}
    </>
  );
}
// Tools a behaviour run can start: the same three the server accepts for the CLI route.
const RUN_TOOLS = ['claude-cli', 'codex-cli', 'agy-cli'];
/** The provider of a configuration, picked from what AI settings know, with the state of each so a person sees why a run may be refused. */
function ProviderField({
  route,
  value,
  change,
}: {
  route: 'cli' | 'api';
  value: string;
  change: (provider: string, defaultModel?: string) => void;
}) {
  const { L } = useWorkspaceSession();
  const [state, setState] = useState<AIIntegrationState | null>(null);
  useEffect(() => {
    let live = true;
    request<AIIntegrationState>('/api/ai/state').then(
      s => {
        if (live) setState(s);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [route]);
  const choices = Object.values(state?.providers || {}).filter(p =>
    route === 'cli' ? RUN_TOOLS.includes(p.id) : !p.id.endsWith('-cli'),
  );
  const note = (p: AIProviderConfig) =>
    isUsable(p)
      ? ''
      : !p.enabled
        ? L(' · chưa bật', ' · not turned on')
        : route === 'cli'
          ? L(' · chưa cài', ' · not installed')
          : L(' · chưa có key', ' · no key');
  return (
    <label>
      {L('Provider', 'Provider')}
      <select
        aria-label={L('Provider phiên thử', 'Trial provider')}
        value={value}
        onChange={e => change(e.target.value, state?.providers[e.target.value]?.defaultModel)}
      >
        <option value="">{L('Chọn provider', 'Choose a provider')}</option>
        {choices.map(p => (
          <option key={p.id} value={p.id}>
            {p.name}
            {note(p)}
          </option>
        ))}
        {value && !choices.some(p => p.id === value) && (
          <option value={value}>
            {value}
            {state ? L(' · không có trong Cài đặt AI', ' · not in AI settings') : ''}
          </option>
        )}
      </select>
    </label>
  );
}
export function ConfigNode() {
  const { L, trialModel: m, workspaces } = useWorkspaceSession(),
    v = m.config;
  const kind = (value: TrialConfigInput['kind']) =>
    m.patchConfig({
      kind: value,
      route: value === 'agents' ? 'cli' : 'browser-external',
      target: value === 'agents' ? '' : 'chatgpt',
      provider: '',
      model: '',
      effort: '',
      sampleWorkspaceId: '',
    });
  return (
    <section className="trial-form" aria-label={L('Cấu hình phiên thử', 'Trial configuration')}>
      <Status />
      <fieldset disabled={!m.enabled}>
        <label>
          {L('Cấu hình đã lưu', 'Saved configuration')}
          <select
            aria-label={L('Cấu hình đã lưu', 'Saved configuration')}
            disabled={m.configDirty}
            value={m.configId}
            onChange={e => m.selectConfig(e.target.value)}
          >
            <option value="">{L('Tạo cấu hình mới', 'New configuration')}</option>
            {m.data.configs.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} · r{c.revision}
              </option>
            ))}
          </select>
        </label>
        <label>
          {L('Tên cấu hình', 'Configuration name')}
          <input value={v.name} onChange={e => m.patchConfig({ name: e.target.value })} />
        </label>
        <label>
          {L('Loại tài liệu phiên thử', 'Trial document kind')}
          <select
            aria-label={L('Loại tài liệu phiên thử', 'Trial document kind')}
            value={v.kind}
            onChange={e => kind(e.target.value as TrialConfigInput['kind'])}
          >
            <option value="agents">AGENTS.md</option>
            <option value="ci">Custom instructions</option>
            <option value="prompt">Prompt</option>
          </select>
        </label>
        <label>
          {L('Tuyến thử', 'Trial route')}
          <select
            aria-label={L('Tuyến thử', 'Trial route')}
            value={v.route}
            onChange={e => m.patchConfig({ route: e.target.value as TrialConfigInput['route'] })}
          >
            {v.kind === 'agents' ? (
              <>
                <option value="cli">CLI · test drive</option>
                <option value="api">{L('API · so phản hồi', 'API · compare responses')}</option>
              </>
            ) : (
              <>
                <option value="browser-external">{L('Trình duyệt ngoài', 'External browser')}</option>
                <option value="browser-internal">{L('Trình duyệt tích hợp', 'Integrated browser')}</option>
              </>
            )}
          </select>
        </label>
        {v.kind === 'agents' ? (
          <>
            <ProviderField
              route={v.route === 'cli' ? 'cli' : 'api'}
              value={v.provider}
              change={(provider, defaultModel) =>
                m.patchConfig({ provider, ...(defaultModel && !v.model.trim() ? { model: defaultModel } : {}) })
              }
            />
            <label>
              {L('Model phiên thử', 'Trial model')}
              <input value={v.model} onChange={e => m.patchConfig({ model: e.target.value })} />
            </label>
            <label>
              {L('Effort (tùy chọn)', 'Effort (optional)')}
              <input value={v.effort} onChange={e => m.patchConfig({ effort: e.target.value })} />
            </label>
            {v.route === 'cli' && (
              <label>
                {L('Workspace mẫu', 'Sample workspace')}
                <select
                  value={v.sampleWorkspaceId}
                  onChange={e => m.patchConfig({ sampleWorkspaceId: e.target.value })}
                >
                  <option value="">{L('Chưa chọn', 'Not selected')}</option>
                  {workspaces.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.rootPath}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <small>
              {v.route === 'api'
                ? L(
                    'API chỉ so phản hồi với chỉ dẫn được gửi; không chứng minh agent đã đọc AGENTS.md từ đĩa.',
                    'API compares responses to the supplied instructions; it does not prove an agent read AGENTS.md from disk.',
                  )
                : L(
                    'CLI chạy agent trên một bản sao của workspace mẫu, với bản A hoặc B ghi thành AGENTS.md.',
                    'CLI runs the agent on a copy of the sample workspace, with version A or B written as AGENTS.md.',
                  )}{' '}
              {L(
                'Chỉ lưu ID provider và model; không nhập API key ở node này.',
                'Only provider IDs and models are stored; do not enter API keys in this node.',
              )}
            </small>
          </>
        ) : (
          <>
            <label>
              {L('Nền tảng đích', 'Target platform')}
              <select
                aria-label={L('Nền tảng đích', 'Target platform')}
                value={v.target}
                onChange={e => m.patchConfig({ target: e.target.value })}
              >
                {PLATFORMS.filter(p => p.surface === 'field').map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {v.kind === 'prompt'
                ? L('Đầu vào A/B đặt vào tin nhắn người dùng.', 'A/B inputs belong in the user message.')
                : L(
                    'Đầu vào A/B đặt vào vùng chỉ dẫn của nền tảng đã chọn.',
                    'A/B inputs belong in the instruction field of the selected platform.',
                  )}{' '}
              {L(
                'Tuyến này chỉ lưu kế hoạch; app chưa điều khiển trình duyệt.',
                'This route only saves the plan; the app does not control a browser yet.',
              )}
            </small>
          </>
        )}
        <div className="row">
          <button disabled={!m.configDirty} onClick={() => void m.saveConfig()}>
            {L('Lưu cấu hình', 'Save configuration')}
          </button>
          <button disabled={!m.configDirty} onClick={m.discardConfig}>
            {L('Bỏ sửa cấu hình', 'Discard configuration edits')}
          </button>
        </div>
      </fieldset>
    </section>
  );
}
export function ScenarioNode() {
  const { L, trialModel: m } = useWorkspaceSession(),
    v = m.scenario;
  return (
    <section className="trial-form" aria-label={L('Tình huống phiên thử', 'Trial scenario')}>
      <Status />
      <fieldset disabled={!m.enabled}>
        <label>
          {L('Tình huống đã lưu', 'Saved scenario')}
          <select
            aria-label={L('Tình huống đã lưu', 'Saved scenario')}
            disabled={m.scenarioDirty}
            value={m.scenarioId}
            onChange={e => m.selectScenario(e.target.value)}
          >
            <option value="">{L('Tạo tình huống mới', 'New scenario')}</option>
            {m.data.scenarios.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} · r{c.revision}
              </option>
            ))}
          </select>
        </label>
        <label>
          {L('Tên tình huống', 'Scenario name')}
          <input value={v.name} onChange={e => m.patchScenario({ name: e.target.value })} />
        </label>
        <label>
          {L('Nhiệm vụ / đầu vào', 'Task / input')}
          <textarea
            aria-label={L('Nhiệm vụ / đầu vào', 'Task / input')}
            value={v.task}
            onChange={e => m.patchScenario({ task: e.target.value })}
          />
        </label>
        <label>
          {L('Tiêu chí đánh giá', 'Evaluation criteria')}
          <textarea
            aria-label={L('Tiêu chí đánh giá', 'Evaluation criteria')}
            value={v.expected}
            onChange={e => m.patchScenario({ expected: e.target.value })}
          />
        </label>
        <small>
          {L(
            'Tiêu chí là mô tả để đánh giá phiên thử; lưu tình huống không tự tạo kết luận đạt / không đạt.',
            'Criteria describe how to evaluate the trial; saving a scenario does not produce a pass or fail verdict.',
          )}
        </small>
        <div className="row">
          <button disabled={!m.scenarioDirty} onClick={() => void m.saveScenario()}>
            {L('Lưu tình huống', 'Save scenario')}
          </button>
          <button disabled={!m.scenarioDirty} onClick={m.discardScenario}>
            {L('Bỏ sửa tình huống', 'Discard scenario edits')}
          </button>
        </div>
      </fieldset>
    </section>
  );
}
export function ManifestNode() {
  const { L, active, trialModel: m, comparisonModel: c, studioModel: studio } = useWorkspaceSession();
  const config = m.data.configs.find(v => v.id === m.configId),
    scenario = m.data.scenarios.find(v => v.id === m.scenarioId),
    saved = m.data.manifests.find(v => v.id === m.manifestId);
  const result = c.result,
    valid = !!result && !c.stale && !c.comparing;
  const prepare = () => {
    if (result && valid)
      void m.prepare({
        left: c.source(result.left),
        right: c.source(result.right),
        leftHash: result.left.contentHash,
        rightHash: result.right.contentHash,
      });
  };
  return (
    <section className="trial-form" aria-label={L('Manifest phiên thử', 'Trial manifest')}>
      <Status />
      <fieldset disabled={!m.enabled}>
        <p>
          <button onClick={() => studio.open('config')}>{L('Mở node cấu hình', 'Open configuration node')}</button>{' '}
          <strong>
            {config?.name || L('Chưa chọn cấu hình', 'No configuration selected')}
            {config ? ` · r${config.revision}` : ''}
          </strong>
        </p>
        <p>
          <button onClick={() => studio.open('scenario')}>{L('Mở node tình huống', 'Open scenario node')}</button>{' '}
          <strong>
            {scenario?.name || L('Chưa chọn tình huống', 'No scenario selected')}
            {scenario ? ` · r${scenario.revision}` : ''}
          </strong>
        </p>
        <label>
          {L('Tên phiên thử', 'Trial name')}
          <input value={m.name} onChange={e => m.setName(e.target.value)} />
        </label>
        <p>
          {valid
            ? L(
                'Đã phân giải A/B đầy đủ. Manifest sẽ đọc lại và đối chiếu hash trước khi lưu.',
                'Complete A/B inputs have been compared. The manifest rereads them and checks hashes before saving.',
              )
            : L(
                'Kiểm tra đầu vào của module Testing trước khi xác nhận phiên thử.',
                'Check the Testing module inputs before confirming a trial.',
              )}
        </p>
        {valid && (
          <div className="trial-hashes">
            {(['left', 'right'] as const).map((side, i) => (
              <small key={side}>
                {i ? 'B' : 'A'} · {result[side].relativePath || L('Văn bản dán', 'Pasted text')} · {result[side].kind}
                <code>{result[side].contentHash}</code>
              </small>
            ))}
          </div>
        )}
        <label className="trial-confirm">
          <input
            type="checkbox"
            checked={m.confirmed}
            disabled={!valid || !config || !scenario || m.configDirty || m.scenarioDirty}
            onChange={e => m.setConfirmed(e.target.checked)}
          />
          {L(
            'Tôi xác nhận A/B đầy đủ, cấu hình và tình huống đã chọn',
            'I confirm complete A/B inputs, configuration and scenario',
          )}
        </label>
        <button
          disabled={
            !valid || !m.confirmed || !m.name.trim() || !config || !scenario || m.configDirty || m.scenarioDirty
          }
          onClick={prepare}
        >
          {L('Lưu manifest phiên thử', 'Save trial manifest')}
        </button>
        <small>
          {L(
            'Manifest bất biến có trạng thái chuẩn bị, chưa thực thi và chưa có kết quả. Sửa nguồn hoặc cấu hình sau này không thay bản đã lưu.',
            'The immutable manifest is prepared, not executed, and has no results. Later source or configuration edits do not change this saved copy.',
          )}
        </small>
        <label>
          {L('Phiên thử đã lưu', 'Saved trials')}
          <select
            aria-label={L('Phiên thử đã lưu', 'Saved trials')}
            value={m.manifestId}
            onChange={e => m.selectManifest(e.target.value)}
          >
            <option value="">{L('Chọn manifest', 'Choose a manifest')}</option>
            {m.data.manifests.map(v => (
              <option key={v.id} value={v.id}>
                {v.name} · {new Date(v.createdAt).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
        {saved && (
          <article className="trial-frozen" data-testid="frozen-manifest">
            <h3>{saved.name}</h3>
            <p>
              {m.runs(active, saved.id).runs.length
                ? L('Đã chuẩn bị · Kết quả nằm ở các lần chạy bên dưới', 'Prepared · Results are in the runs below')
                : L('Đã chuẩn bị · Chưa thực thi · Chưa có kết quả', 'Prepared · Not executed · No results')}
            </p>
            <code>{saved.id}</code>
            <p>
              {saved.evidenceKind} · {saved.inputPlacement}
            </p>
            <p>
              {saved.config.name} · r{saved.config.revision} · {saved.config.kind} · {saved.config.provider}{' '}
              {saved.config.model} · {saved.config.target}
            </p>
            <small>
              {L('Tuyến', 'Route')}: {saved.config.route} · Effort: {saved.config.effort || '—'} ·{' '}
              {L('Workspace mẫu', 'Sample workspace')}: {saved.config.sampleWorkspaceId || '—'}
            </small>
            <h4>
              {saved.scenario.name} · r{saved.scenario.revision}
            </h4>
            <strong>{L('Nhiệm vụ / đầu vào', 'Task / input')}</strong>
            <pre>{saved.scenario.task}</pre>
            <strong>{L('Tiêu chí đánh giá', 'Evaluation criteria')}</strong>
            <pre>{saved.scenario.expected}</pre>
            {(['left', 'right'] as const).map((side, i) => (
              <details key={side}>
                <summary>
                  {L('Bản đầy đủ', 'Complete source')} {i ? 'B' : 'A'} · {saved[side].content.length}{' '}
                  {L('ký tự', 'characters')} · {saved[side].provenance.kind}
                </summary>
                <small>
                  {saved[side].provenance.relativePath || L('Văn bản dán', 'Pasted text')} · workspace{' '}
                  {saved[side].workspaceId || '—'} · revision {saved[side].provenance.revisionId || '—'}
                </small>
                <code>{saved[side].provenance.contentHash}</code>
                <textarea
                  aria-label={`${L('Bản đóng băng', 'Frozen source')} ${i ? 'B' : 'A'}`}
                  readOnly
                  value={saved[side].content}
                />
              </details>
            ))}
          </article>
        )}
      </fieldset>
      {saved && (
        <ManifestRuns
          manifest={saved}
          current={result && !c.stale ? [result.left.contentHash, result.right.contentHash] : null}
        />
      )}
    </section>
  );
}

/** Runs of the shown manifest. They belong to the workspace session: closing or detaching this view stops nothing. */
function ManifestRuns({ manifest, current }: { manifest: TrialManifest; current: [string, string] | null }) {
  const { L, say, active, trialModel: m } = useWorkspaceSession();
  const [attempts, setAttempts] = React.useState(1),
    [shown, setShown] = React.useState('');
  const state = m.runs(active, manifest.id),
    run = state.runs.find(r => r.id === shown) || state.runs[0];
  const runnable =
    manifest.config.kind === 'agents' && (manifest.config.route === 'cli' || manifest.config.route === 'api');
  if (!runnable)
    return (
      <p className="trial-runs">
        {L(
          'Tuyến trình duyệt chưa chạy được; manifest này chỉ ở trạng thái chuẩn bị.',
          'Browser routes cannot run yet; this manifest stays prepared.',
        )}
      </p>
    );
  const order = run ? runOrder(run) : [],
    left = run ? order.filter(c => !runDone(run, c)).length : 0,
    running = !!state.running,
    differs =
      !!current &&
      (current[0] !== manifest.left.provenance.contentHash || current[1] !== manifest.right.provenance.contentHash);
  const verdict = (call: BehaviorCall | undefined) =>
    !call
      ? '—'
      : call.error
        ? `${L('Lỗi', 'Error')}: ${say(call.error)}`
        : call.unscored
          ? L('Chưa chấm', 'Not scored')
          : call.ok
            ? L('Đạt', 'Passed')
            : L('Không đạt', 'Failed');
  const tally = (side: 'a' | 'b') => {
    const calls = run?.calls.filter(c => c.side === side && !c.error && !c.unscored) || [];
    return `${calls.filter(c => c.ok).length}/${calls.length}`;
  };
  return (
    <section className="trial-runs" aria-label={L('Chạy phiên thử', 'Trial runs')} data-testid="manifest-runs">
      <h4>{L('Chạy phiên thử', 'Trial runs')}</h4>
      <small>
        {manifest.config.route === 'api'
          ? L(
              'Mỗi bản được gửi làm system instruction, nhiệm vụ của tình huống làm tin nhắn người dùng.',
              'Each version is sent as the system instruction, the scenario task as the user message.',
            )
          : L(
              'Mỗi bản được ghi thành AGENTS.md trong bản chép thư mục mẫu, rồi agent nhận nhiệm vụ của tình huống.',
              'Each version is written as AGENTS.md in a copy of the sample folder, then the agent gets the scenario task.',
            )}{' '}
        {L('Kết quả thuộc đúng bản trong manifest này.', 'Results belong to the versions frozen in this manifest.')}
      </small>
      {differs && (
        <p role="note" data-testid="manifest-differs">
          {L(
            'Nguồn A/B hiện tại khác bản trong manifest. Lần chạy vẫn dùng bản trong manifest.',
            'The current A/B sources differ from this manifest. Runs still use the manifest versions.',
          )}
        </p>
      )}
      {state.error && <p role="alert">{say(state.error)}</p>}
      <div className="trial-run-controls">
        <label>
          {L('Số lần mỗi bản', 'Attempts per version')}
          <input
            type="number"
            min={1}
            max={TEST_LIMITS.attempts}
            value={attempts}
            disabled={running}
            onChange={e => setAttempts(Math.min(TEST_LIMITS.attempts, Math.max(1, Math.round(+e.target.value) || 1)))}
          />
        </label>
        <button
          disabled={running || !active}
          onClick={() => {
            setShown('');
            void m.startRun(active, manifest.id, attempts);
          }}
        >
          {L('Chạy phiên thử', 'Run trial')}
        </button>
        {running ? (
          <button onClick={() => m.stopRun(active, manifest.id)}>{L('Dừng', 'Stop')}</button>
        ) : (
          run &&
          left > 0 && (
            <button onClick={() => m.continueRun(active, manifest.id, run.id)}>{L('Tiếp tục', 'Continue')}</button>
          )
        )}
      </div>
      {state.runs.length > 1 && (
        <label>
          {L('Lần chạy', 'Run')}
          <select value={run?.id || ''} onChange={e => setShown(e.target.value)}>
            {state.runs.map(r => (
              <option key={r.id} value={r.id}>
                {new Date(r.createdAt).toLocaleString()} · {r.provider} {r.model}
              </option>
            ))}
          </select>
        </label>
      )}
      {run && (
        <div className="trial-run" data-testid="manifest-run">
          <p role="status">
            {running && state.running === run.id && state.progress
              ? L(
                  `Đang chạy bản ${state.progress.side.toUpperCase()}, lần ${state.progress.attempt}…`,
                  `Running version ${state.progress.side.toUpperCase()}, attempt ${state.progress.attempt}…`,
                )
              : left
                ? L(
                    `Đã xong ${order.length - left}/${order.length} lượt.`,
                    `${order.length - left} of ${order.length} calls done.`,
                  )
                : L(`Đã xong ${order.length} lượt.`, `All ${order.length} calls done.`)}{' '}
            {run.tests[0] && !run.tests[0].must.length && !run.tests[0].never.length
              ? L(
                  'Tình huống không có dòng Phải có hoặc Cấm có, nên câu trả lời không được chấm.',
                  'The scenario has no Must have or Must not have line, so answers are not scored.',
                )
              : L(`Đạt: A ${tally('a')} · B ${tally('b')}.`, `Passed: A ${tally('a')} · B ${tally('b')}.`)}
          </p>
          <small>
            {run.provider} · {run.model}
            {run.effort ? ` · ${run.effort}` : ''}
            {run.sample ? ` · ${run.sample.name} (${run.sample.files})` : ''}
          </small>
          <table>
            <thead>
              <tr>
                <th>{L('Lần', 'Attempt')}</th>
                <th>A</th>
                <th>B</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: run.attempts }, (_, i) => i + 1).map(attempt => (
                <tr key={attempt}>
                  <td>{attempt}</td>
                  {(['a', 'b'] as const).map(side => {
                    const call = run.calls.find(c => c.side === side && c.attempt === attempt && c.test === 0);
                    return (
                      <td key={side} data-call={`${side}${attempt}`}>
                        <strong>{verdict(call)}</strong>
                        {call?.answer && <pre>{call.answer}</pre>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
