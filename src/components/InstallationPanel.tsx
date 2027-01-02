import React, { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { InstructionVersion } from '../version-types';
import type { InstallationFile, InstallationState, InstallationTrace } from '../installation-types';

export default function InstallationPanel({ version }: { version: InstructionVersion }) {
  const { L, say, when } = useUi(),
    base = `/workspaces/${version.workspaceId}/installations`;
  const [data, setData] = useState<InstallationState>({ installations: [], traces: [] });
  const [name, setName] = useState(''),
    [instructionPath, setPath] = useState(''),
    [configs, setConfigs] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<Message>('');
  const epoch = useRef(0);
  async function act(action?: () => Promise<unknown>) {
    const token = ++epoch.current;
    setBusy(true);
    setError('');
    try {
      await action?.();
      const result = await api<InstallationState>(base);
      if (token === epoch.current) setData(result);
    } catch (e) {
      if (token === epoch.current) setError(toMessage(e));
    } finally {
      if (token === epoch.current) setBusy(false);
    }
  }
  useEffect(() => {
    void act();
    return () => {
      epoch.current++;
    };
  }, [base]);
  const status = (value: InstallationTrace['status'] | InstallationFile['status']) =>
    ({
      same: L('Khớp byte với phiên bản', 'Exact version bytes'),
      changed: L('Lệch phiên bản dự kiến', 'Different from expected version'),
      observed: L('Đã đọc file', 'File observed'),
      missing: L('Không tìm thấy file', 'File missing'),
      unreadable: L('Không đọc được hoặc file đổi trong lúc đọc', 'Unreadable or changed during read'),
      blocked: L(
        'Bị chặn: symlink/junction, metadata, không phải file hoặc quá 8 MiB',
        'Blocked: symlink/junction, metadata, not a file or over 8 MiB',
      ),
    })[value];
  const bindings = data.installations.filter(v => v.version.id === version.id),
    traces = data.traces.filter(v => v.installation.version.id === version.id);
  return (
    <section
      aria-label={L('Nơi cài đặt và trace', 'Installation and trace')}
      className="stack"
      data-testid="installation-panel"
    >
      <h3>{L('Nơi cài đặt và trace', 'Installation and trace')}</h3>
      <p>
        <small>
          {L(
            'Kiểm tra file tại đường dẫn bạn chỉ định, đối chiếu byte với snapshot này. Đây là quan sát trên đĩa tại thời điểm kiểm tra; chưa chứng minh agent đã nạp hay làm theo cấu hình. Với nội dung dán vào nền tảng, dùng xác nhận dán ở trên.',
            'Read files at the paths you specify and compare bytes with this snapshot. This is a disk observation at check time; it does not prove an agent loaded or followed the configuration. For text pasted into a platform, use the paste confirmation above.',
          )}
        </small>
      </p>
      {error && <p role="alert">{say(error)}</p>}
      <form
        onSubmit={e => {
          e.preventDefault();
          void act(() =>
            api(base, {
              versionId: version.id,
              name,
              instructionPath,
              configPaths: configs
                .split(/\r?\n/)
                .map(p => p.trim())
                .filter(Boolean),
            }),
          );
        }}
      >
        <fieldset disabled={busy} className="stack tightly">
          <label>
            {L('Tên nơi cài đặt', 'Installation name')}
            <input
              required
              maxLength={200}
              aria-label={L('Tên nơi cài đặt', 'Installation name')}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label>
            {L('Đường dẫn file đã cài', 'Installed instruction path')}
            <input
              required
              aria-label={L('Đường dẫn file đã cài', 'Installed instruction path')}
              value={instructionPath}
              onChange={e => setPath(e.target.value)}
              placeholder="C:\project\AGENTS.md"
            />
          </label>
          <label>
            {L(
              'File cấu hình đi kèm · đường dẫn tuyệt đối, mỗi dòng một file',
              'Related configuration files · absolute paths, one per line',
            )}
            <textarea
              className="short"
              aria-label={L('File cấu hình đi kèm', 'Related configuration files')}
              value={configs}
              onChange={e => setConfigs(e.target.value)}
            />
          </label>
          <small>
            {L(
              'Chỉ lưu đường dẫn, SHA-256 và số byte của file cấu hình; không lưu nội dung. Các đường dẫn do bạn khai báo, chưa xác định thứ tự ưu tiên hay cấu hình hiệu lực.',
              'Only paths, SHA-256 and byte counts of configuration files are stored, without their content. These paths are declared by you; precedence and effective configuration are not determined.',
            )}
          </small>
          <button disabled={!name.trim() || !instructionPath.trim()}>
            {L('Liên kết nơi cài đặt', 'Link installation')}
          </button>
        </fieldset>
      </form>
      <button disabled={busy} onClick={() => void act()}>
        {L('Tải lại liên kết và trace', 'Reload installations and traces')}
      </button>
      {bindings.map(binding => (
        <div key={binding.id} className="box pad" data-testid="installation-binding">
          <strong>{binding.name}</strong>
          <p>
            <code>{binding.instructionPath}</code>
          </p>
          <small>
            {L('Phiên bản dự kiến', 'Expected version')}: {binding.version.label} · SHA-256{' '}
            <code>{binding.version.contentHash}</code>
          </small>
          {!!binding.configPaths.length && (
            <ul>
              {binding.configPaths.map(p => (
                <li key={p}>
                  <code>{p}</code>
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <button disabled={busy} onClick={() => void act(() => api(`${base}/${binding.id}/trace`, {}))}>
              {L('Đối chiếu và ghi trace', 'Check and record trace')}
            </button>
            <button disabled={busy} onClick={() => void act(() => api(`${base}/${binding.id}`, {}, 'DELETE'))}>
              {L('Gỡ liên kết · giữ trace', 'Unlink · keep traces')}
            </button>
          </div>
        </div>
      ))}
      {!!traces.length && (
        <details open>
          <summary>
            {L('Lịch sử đối chiếu', 'Check history')} ({traces.length})
          </summary>
          {traces.map(trace => (
            <article key={trace.id} className="box pad" data-testid="installation-trace">
              <strong>
                {trace.installation.name} · {status(trace.status)}
              </strong>
              <p>{when(trace.checkedAt)}</p>
              <p>
                {L('Dự kiến', 'Expected')}: {trace.installation.version.label} ·{' '}
                <code>{trace.installation.version.contentHash}</code>
              </p>
              <p>
                <code>{trace.instruction.path}</code>
                <br />
                SHA-256: <code>{trace.instruction.hash || '—'}</code> · {trace.instruction.bytes ?? '—'} byte
              </p>
              {!!trace.matchingVersions.length && (
                <p>
                  {L('Khớp các phiên bản cùng dòng', 'Matching versions in this line')}:{' '}
                  {trace.matchingVersions.map(v => v.label).join(', ')}
                </p>
              )}
              {trace.configs.map(file => (
                <p key={file.path}>
                  <code>{file.path}</code>
                  <br />
                  {status(file.status)} · SHA-256: <code>{file.hash || '—'}</code> · {file.bytes ?? '—'} byte
                </p>
              ))}
            </article>
          ))}
        </details>
      )}
    </section>
  );
}
