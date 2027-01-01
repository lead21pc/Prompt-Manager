import { AuditFindings } from './OperationPanel';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
export type { AuditChecks } from '../sessions/section-audit-session';

export default function SectionAudit() {
  const { sectionModel, operationModel } = useWorkspaceSession();
  const { provider, model, own, operation } = operationModel;
  const checks = operation === 'audit' ? own.set : null;
  const { L, say, n, parts, at, current, earlier, name, run, finished, found, failed, stale, stopAfterPart } =
    sectionModel;
  return (
    <section className="box" aria-label={L('Kiểm từng phần', 'Check part by part')}>
      <div className="head">
        <h2>{L('Kiểm từng phần', 'Check part by part')}</h2>
        <strong data-testid="parts-progress">
          {finished}/{parts.length} {L('phần', parts.length === 1 ? 'part' : 'parts')} · {n(found)}{' '}
          {L('phát hiện', found === 1 ? 'finding' : 'findings')}
        </strong>
        {at >= 0 ? (
          <button
            onClick={() => {
              stopAfterPart();
            }}
          >
            {L('Dừng sau phần này', 'Stop after this part')}
          </button>
        ) : (
          <button className="go" disabled={!provider || !model || finished === parts.length} onClick={() => void run()}>
            {failed
              ? L('Chạy lại phần lỗi', 'Rerun the failed parts')
              : stale && !finished
                ? L(`Kiểm lại ${parts.length} phần`, `Check the ${parts.length} parts again`)
                : finished
                  ? L('Chạy tiếp', 'Go on')
                  : `${L('Kiểm', 'Check')} ${parts.length} ${L('phần', parts.length === 1 ? 'part' : 'parts')}`}
          </button>
        )}
      </div>
      <p className="pad tight">
        <small>
          {checks
            ? L(`Theo bộ câu hỏi ${checks.path}.`, `Against the set of checks ${checks.name}.`)
            : L(
                'Theo các câu hỏi của app; chọn bộ câu hỏi riêng ở “Việc cần làm: Kiểm tra” nếu cần.',
                'Against the app’s own questions; choose a set of your own under the audit task if you need one.',
              )}{' '}
          {L(
            `Mỗi phần là một lần gọi AI. Hai câu chống nhau ở hai phần khác nhau có thể bị bỏ sót.`,
            'Each part is one AI call. Two clashing rules in different parts can be missed.',
          )}
        </small>
      </p>
      {!!stale && (
        <p className="pad tight note" role="note">
          <small>
            {L(
              `${n(stale)} phần có kết quả của lần kiểm trước, khi model, yêu cầu bổ sung hoặc bộ câu hỏi còn khác. Các kết quả đó không được tính; bấm kiểm để kiểm lại.`,
              `${n(stale)} ${stale === 1 ? 'part has a result' : 'parts have results'} from an earlier check, made with another model, extra request or set of checks. They do not count; press check to check again.`,
            )}
          </small>
        </p>
      )}
      {parts.map((part, i) => (
        <details key={i} open={!!current(i)?.findings?.length || !!current(i)?.error}>
          <summary>
            {i + 1}. {name(i)}{' '}
            <small>
              {at === i
                ? L('đang kiểm…', 'checking…')
                : current(i)?.error
                  ? L('lỗi', 'failed')
                  : current(i)?.findings
                    ? `${n(current(i)!.findings!.length)} ${L('phát hiện', 'findings')}`
                    : earlier(i)
                      ? L('kết quả của lần kiểm trước, không tính', 'from an earlier check, not counted')
                      : `${n(part.end - part.start)} ${L('ký tự', 'characters')}`}
            </small>
          </summary>
          {current(i)?.error && (
            <p role="alert" className="note bad">
              {say(current(i)!.error!)}
            </p>
          )}
          {current(i)?.findings && <AuditFindings findings={current(i)!.findings!} />}
          {earlier(i)?.findings && (
            <div className="earlier">
              <p>
                <small>{L('Lần kiểm trước, với điều kiện khác:', 'The earlier check, under other conditions:')}</small>
              </p>
              <AuditFindings findings={earlier(i)!.findings!} />
            </div>
          )}
        </details>
      ))}
    </section>
  );
}
