import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { TEST_LIMITS, TOOL_NAMES } from '../agent-tests';
import type { Side, Verdict } from '../agent-tests';
import AgentBox from './AgentBox';
import { keep } from '../storage';
import { setSettings } from '../settings';
import type { Pair } from '../settings';

const SAMPLE = 'pm-behavior-sample',
  ATTEMPTS = 'pm-behavior-attempts',
  NO_FOLDER = '-';
const VERDICTS: Record<Verdict, Pair> = {
  better: ['B tốt hơn', 'B better'],
  worse: ['B kém đi', 'B worse'],
  same: ['Như nhau', 'Same'],
  pending: ['Chưa đủ', 'Not run in full'],
};
/**
 * Tests how a coding agent follows AGENTS.md version A and version B: the same tasks, in a copy of a sample folder, a few times each.
 * Only an agent's own answers are scored, by the wanted and forbidden words of each case; nothing is graded by hand.
 */
export default function BehaviorTest() {
  const { behaviorModel } = useWorkspaceSession();
  const {
    workspaceId,
    L,
    say,
    n,
    tab,
    when,
    agentSaved,
    setAgentSaved,
    files,
    set,
    file,
    folders,
    sample,
    setSample,
    attempts,
    setAttempts,
    choice,
    setChoice,
    runs,
    setShownId,
    busy,
    error,
    note,
    current,
    setEntryId,
    run,
    rows,
    checked,
    proposed,
    entry,
    sampleOk,
    total,
    left0,
    pick,
    make,
    go,
    start,
    stop,
    record,
  } = behaviorModel;
  const share = (k: number, of: number) => (
    <span className="share">
      <i style={{ width: `${of ? (k / of) * 100 : 0}%` }} />
      <b>
        {n(k)}/{n(of)}
      </b>
    </span>
  );
  return (
    <div className="behavior" data-testid="behavior">
      <section className="results" aria-label={L('Kết quả test hành vi', 'Behaviour test results')}>
        <h2>{L('Agent làm theo bản nào tốt hơn?', 'Which version does the agent follow better?')}</h2>
        {checked.error && (
          <p role="alert" className="note bad">
            {say(checked.error)}
          </p>
        )}
        {!run ? (
          <p>
            {L(
              'Chưa chạy lần nào cho cặp này. Chọn bộ test, thư mục mẫu và agent ở cột bên phải, rồi bấm Chạy.',
              'No run yet for this pair. Choose a set of tests, a sample folder and an agent on the right, then press Run.',
            )}
          </p>
        ) : (
          <>
            <p>
              <small>
                {TOOL_NAMES[run.provider] || run.provider} · {run.model}
                {run.effort ? ` · ${run.effort}` : ''} ·{' '}
                {run.sample ? `${run.sample.name} (${n(run.sample.files)} file)` : L('thư mục trống', 'empty folder')} ·{' '}
                {L(
                  `${n(run.attempts)} lần mỗi bản`,
                  `${n(run.attempts)} ${run.attempts === 1 ? 'attempt' : 'attempts'} per version`,
                )}{' '}
                · {when(run.createdAt)}
              </small>
              {runs.length > 1 && (
                <select aria-label={L('Lần chạy', 'Run')} value={run.id} onChange={e => setShownId(e.target.value)}>
                  {runs.map(r => (
                    <option key={r.id} value={r.id}>
                      {when(r.createdAt)} · {TOOL_NAMES[r.provider] || r.provider} · {r.model}
                    </option>
                  ))}
                </select>
              )}
            </p>
            <table>
              <thead>
                <tr>
                  <th>{L('Tình huống', 'Case')}</th>
                  <th>A</th>
                  <th>B</th>
                  <th>{L('Kết quả', 'Result')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.index} data-verdict={r.verdict}>
                    <th scope="row">
                      <details>
                        <summary>{r.test.title}</summary>
                        <p>
                          <small>
                            {L('Việc', 'Task')}: {r.test.task}
                          </small>
                        </p>
                        {(['a', 'b'] as Side[]).map(side => (
                          <div key={side} className="answers">
                            <b>{side.toUpperCase()}</b>
                            {run.calls
                              .filter(c => c.test === r.index && c.side === side)
                              .sort((x, y) => x.attempt - y.attempt)
                              .map(c => {
                                const scan = c.error ? null : checked.result?.scans?.[run.calls.indexOf(c)];
                                return (
                                  <div key={c.attempt} data-ok={c.ok || undefined}>
                                    <small>
                                      {L('Lần', 'Attempt')} {n(c.attempt)} ·{' '}
                                      {c.error ? L('lỗi', 'error') : c.ok ? L('đạt', 'pass') : L('không đạt', 'fail')} ·{' '}
                                      {n(c.seconds)}s
                                      {scan &&
                                        scan.found.length > 0 &&
                                        ` · ${L('có', 'has')} ${scan.found.map(f => f.word).join(', ')}`}
                                      {scan &&
                                        scan.missing.length > 0 &&
                                        ` · ${L('thiếu từ phải có', 'no wanted word')}`}
                                      {scan &&
                                        scan.forbidden.length > 0 &&
                                        ` · ${L('có từ cấm', 'forbidden')}: ${scan.forbidden.map(f => f.word).join(', ')}`}
                                    </small>
                                    <pre>{c.error ? say(c.error) : c.answer}</pre>
                                  </div>
                                );
                              })}
                          </div>
                        ))}
                      </details>
                    </th>
                    <td>
                      {share(r.a.ok, r.a.ran || run.attempts)}
                      {r.a.failed > 0 && <small>{L(`${n(r.a.failed)} lỗi`, `${n(r.a.failed)} failed`)}</small>}
                    </td>
                    <td>
                      {share(r.b.ok, r.b.ran || run.attempts)}
                      {r.b.failed > 0 && <small>{L(`${n(r.b.failed)} lỗi`, `${n(r.b.failed)} failed`)}</small>}
                    </td>
                    <td>
                      <span className="verdict">{say(VERDICTS[r.verdict])}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              <small>
                {L(
                  'Đạt: câu trả lời có ít nhất một từ “Phải có” và không có từ “Cấm có”. Lần gọi bị lỗi không tính vào bản nào. Vài lần chạy chỉ là mẫu thử: chênh một lần có thể do may rủi.',
                  'Pass: the answer has at least one “Must have” word and no “Must not have” word. A call that failed counts for neither version. A few attempts are samples: a difference of one can be chance.',
                )}
              </small>
            </p>
          </>
        )}
      </section>
      <aside className="setup" aria-label={L('Thiết lập test hành vi', 'Behaviour test setup')}>
        <label>
          {L('Bộ test', 'Set of tests')}
          <select value={file?.id || ''} onChange={e => pick(e.target.value)}>
            <option value="">
              {files.length
                ? L('Chọn file .tests.md…', 'Choose a .tests.md file…')
                : L('Chưa có file .tests.md', 'No .tests.md file yet')}
            </option>
            {files.map(f => (
              <option key={f.id} value={f.id}>
                {f.relativePath}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <button disabled={!workspaceId} onClick={() => void make()}>
            {L('Tạo bộ test mẫu', 'Make a sample set')}
          </button>
        </div>
        {set && (
          <small>
            {set.name || set.path} ·{' '}
            {L(
              `${n(set.tests.length)} tình huống`,
              `${n(set.tests.length)} ${set.tests.length === 1 ? 'case' : 'cases'}`,
            )}
            . {L('Sửa file ở tab Soạn.', 'Edit the file in the Write tab.')}
          </small>
        )}
        {set?.problems.map((p, i) => (
          <p key={i} role="alert" className="note bad">
            {say(p)}
          </p>
        ))}
        <label>
          {L('Thư mục mẫu', 'Sample folder')}
          <select
            value={sampleOk ? sample : ''}
            onChange={e => {
              setSample(e.target.value);
              keep(SAMPLE, e.target.value);
            }}
          >
            <option value="">{L('Chọn thư mục…', 'Choose a folder…')}</option>
            <option value={NO_FOLDER}>{L('Không dùng (thư mục trống)', 'None (an empty folder)')}</option>
            {folders.map(f => (
              <option key={f.id} value={f.id}>
                {f.rootPath}
              </option>
            ))}
          </select>
        </label>
        <small>
          {L(
            'Thư mục đã thêm vào app. Mỗi lần gọi dùng một bản sao mới, không có .git, node_modules, thư mục build, .env, file khóa và luật của công cụ khác; AGENTS.md ở gốc bản sao là bản đang thử.',
            'A folder added to the app. Each call gets a fresh copy without .git, node_modules, build folders, .env, key files and other tools’ rules; the AGENTS.md at the top of the copy is the version under test.',
          )}
        </small>
        <label>
          {L(`Số lần mỗi tình huống: ${n(attempts)}`, `Attempts per case: ${n(attempts)}`)}
          <input
            type="range"
            min={1}
            max={TEST_LIMITS.attempts}
            value={attempts}
            onChange={e => {
              const v = Number(e.target.value);
              setAttempts(v);
              keep(ATTEMPTS, v);
            }}
          />
        </label>
        <AgentBox
          preferences={{ saved: agentSaved, setSaved: setAgentSaved }}
          cli
          onChoice={setChoice}
          calls={total}
          active={tab === 'diff'}
        />
        <p className="note" role="note">
          {L(
            'Agent đọc file trong bản sao và gửi những gì nó đọc, cùng bản AGENTS.md, tới nhà cung cấp của nó. Chỉ chọn thư mục bạn được phép gửi đi.',
            'The agent reads files in the copy and sends what it reads, with the AGENTS.md, to its provider. Choose only a folder you may send.',
          )}
          {choice?.provider === 'agy-cli' &&
            ` ${L('Antigravity còn nạp hướng dẫn chung của bạn (~/.gemini/GEMINI.md) cho cả hai bản. Nó đôi khi muốn chạy lệnh để xem thư mục; lần gọi đó dừng mà không trả lời, không tính cho bản nào, và chạy tiếp được.', 'Antigravity also loads your global instructions (~/.gemini/GEMINI.md), for both versions alike. It sometimes wants to run a command to look at the folder; such a call ends without an answer, counts for neither version and can be run again.')}`}
          {choice?.provider === 'codex-cli' &&
            ` ${L('Codex còn nạp ~/.codex/AGENTS.md của bạn cho cả hai bản.', 'Codex also loads your ~/.codex/AGENTS.md, for both versions alike.')}`}
        </p>
        <div className="row">
          {busy ? (
            <button onClick={stop}>{L('Dừng', 'Stop')}</button>
          ) : (
            <>
              <button className="go" disabled={!set?.tests.length || !choice || !sampleOk} onClick={() => void start()}>
                {L(`Chạy ${n(total)} lần gọi`, `Run ${n(total)} ${total === 1 ? 'call' : 'calls'}`)}
              </button>
              {run && left0 > 0 && (
                <button onClick={() => void go(run)}>
                  {L(`Chạy tiếp ${n(left0)} lần còn lại`, `Continue the ${n(left0)} left`)}
                </button>
              )}
            </>
          )}
        </div>
        <small>
          {busy
            ? current
            : L(
                'Mỗi lần gọi có thể mất vài phút. Agent chỉ được đọc file; nó không sửa, không chạy lệnh.',
                'Each call can take minutes. The agent may only read files; it cannot change them or run commands.',
              )}
        </small>
        {error && (
          <p role="alert" className="note bad">
            {say(error)}
          </p>
        )}
        {run && (
          <div className="record">
            <b>{L('Ghi vào Changelog', 'Record in the changelog')}</b>
            {proposed.length ? (
              <>
                <select
                  aria-label={L('Mục changelog', 'Changelog entry')}
                  value={entry?.id || ''}
                  onChange={e => setEntryId(e.target.value)}
                >
                  {proposed.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.text.split('\n')[0].slice(0, 80) || e.id}
                    </option>
                  ))}
                </select>
                <button disabled={busy} onClick={() => void record()}>
                  {L('Ghi là “Thử có kiểm soát”', 'Record as “Controlled test”')}
                </button>
              </>
            ) : (
              <small>
                {L(
                  'Chưa có mục đề xuất cho cặp đang thử. Ghi thay đổi rồi tạo mục ở tab Changelog trước.',
                  'No proposed entry matches the tested pair. Record the change and make an entry in the Changelog tab first.',
                )}{' '}
                <button onClick={() => setSettings({ tab: 'log' })}>{L('Mở Changelog', 'Open the changelog')}</button>
              </small>
            )}
            {note && <small role="status">{say(note)}</small>}
          </div>
        )}
      </aside>
    </div>
  );
}
