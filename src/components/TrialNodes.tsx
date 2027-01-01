import React from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import type { TrialConfigInput } from '../trial-types';
import { PLATFORMS } from '../instruction-platforms';
import '../trial.css';

function Status() {
  const { active, L, say, trialModel: m } = useWorkspaceSession();
  return (
    <>
      {!active ? (
        <p>
          {L('Đăng ký hoặc chọn workspace để lưu các node M3.', 'Register or select a workspace to save M3 nodes.')}
        </p>
      ) : m.loading ? (
        <p role="status">{L('Đang đọc dữ liệu M3…', 'Reading M3 data\u2026')}</p>
      ) : null}
      {m.error && <p role="alert">{say(m.error)}</p>}
      {m.notice && <p role="status">{say(m.notice)}</p>}
      <button disabled={!active || m.busy || m.configDirty || m.scenarioDirty} onClick={m.reload}>
        {L('Tải lại dữ liệu M3', 'Reload M3 data')}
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
            <label>
              Provider ID
              <input
                value={v.provider}
                placeholder={L('ID từ Cài đặt AI', 'ID from AI settings')}
                onChange={e => m.patchConfig({ provider: e.target.value })}
              />
            </label>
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
                    'CLI ghi nhận ý định test drive trên workspace mẫu. M3 chưa sao chép hay thực thi agent.',
                    'CLI records a planned test drive on a sample workspace. M3 does not copy files or execute an agent.',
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
              {L('M3 lưu kế hoạch; chưa điều khiển trình duyệt.', 'M3 saves the plan; it does not control a browser.')}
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
  const { L, trialModel: m, comparisonModel: c, studioModel: studio } = useWorkspaceSession();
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
            <p>{L('Đã chuẩn bị · Chưa thực thi · Chưa có kết quả', 'Prepared · Not executed · No results')}</p>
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
    </section>
  );
}
