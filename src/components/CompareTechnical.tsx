import { PAIRING } from '../differences';
import { count, patchText, sectionOf } from '../compare-summary';
import { copyText } from './clipboard';
import { keep } from '../storage';
import { toMessage } from '../settings';
import type { Message } from '../settings';
import type { DocumentComparison } from '../workspace-types';
import { useCompareView, PAIRING_KEY, LOG, save, fileName } from './compare-view';

export function CompareTechnical({ result }: { result: DocumentComparison }) {
  const {
    L,
    say,
    n,
    lang,
    when,
    a,
    b,
    pairing,
    setPairing,
    pattern,
    setPattern,
    decided,
    list,
    choice,
    log,
    setLog,
    note2,
    setNote2,
    setNote,
    preview,
    previewError,
    byId,
    slow,
    regex,
    filtered,
    matched,
    calls,
    agents,
  } = useCompareView();
  const names = [result.left, result.right].map(s =>
    s.kind === 'text' ? L('văn bản dán', 'pasted text') : s.relativePath,
  );
  const report = () =>
    JSON.stringify(
      {
        app: 'Capability-PromptManager',
        made: new Date().toISOString(),
        pairing,
        a: { path: result.left.relativePath || null, source: result.left.kind, sha256: result.left.contentHash },
        b: { path: result.right.relativePath || null, source: result.right.kind, sha256: result.right.contentHash },
        joined: decided.join,
        counts: count(list),
        differences: list.map(({ words: _words, ...d }) => ({
          ...d,
          section: sectionOf(d),
          ...(byId[d.id] ? { agent: (({ of: _of, ...said }) => said)(byId[d.id]) } : {}),
        })),
        agents,
      },
      null,
      2,
    );
  const done = (m: Message) => setNote(m),
    failed = (e: unknown) => setNote(toMessage(e));
  return (
    <div className="technical" data-testid="technical">
      <section>
        <h2>{L('Cách ghép câu', 'How sentences are paired')}</h2>
        <label>
          <span>
            {L('Ngưỡng giống nhau', 'How alike')}: <b>{n(Math.round(pairing * 100))}%</b>
          </span>
          <input
            type="range"
            min={PAIRING.min * 100}
            max={PAIRING.max * 100}
            step={5}
            value={Math.round(pairing * 100)}
            onChange={e => {
              const v = Number(e.target.value) / 100;
              setPairing(v);
              keep(PAIRING_KEY, v);
            }}
          />
        </label>
        <p>
          <small>
            {L(
              'Hai câu chung từ ít nhất ngần này thì tính là một câu được viết lại (Đổi); thấp hơn thì là một câu Mất và một câu Thêm. Mặc định 50%. Câu bạn tự ghép thì luôn là Đổi.',
              'Two sentences that share at least this many words count as one reworded sentence (Changed); below it, one Lost and one Added. The default is 50%. Sentences you joined are always Changed.',
            )}
          </small>
        </p>
        <label>
          {L('Lọc bằng regex', 'Filter with a regex')}
          <input
            value={pattern}
            spellCheck={false}
            placeholder="\b(never|always|must)\b"
            onChange={e => setPattern(e.target.value)}
            aria-invalid={regex === undefined || undefined}
          />
        </label>
        {filtered.error && (
          <p role="alert" className="note bad">
            {say(filtered.error)}
          </p>
        )}
        <p>
          <small>
            {regex === undefined ? (
              <span role="alert">
                {slow
                  ? L(
                      'Một nhóm lặp lại có lặp hoặc có lựa chọn bên trong, như (a+)+, có thể làm treo app; viết lại không lặp nhóm.',
                      'A repeated group that repeats or has alternatives inside, as in (a+)+, can freeze the app; write it without repeating the group.',
                    )
                  : L('Biểu thức chưa hợp lệ.', 'The expression is not valid.')}
              </span>
            ) : regex ? (
              L(
                `Khớp ${n(matched.length)} / ${n(list.length)} chỗ, trên câu của A hoặc B, không phân biệt hoa thường.`,
                `Matches ${n(matched.length)} of ${n(list.length)}, in the sentence of A or B, ignoring case.`,
              )
            ) : (
              L(
                'Áp dụng cho Tổng quan, Khác biệt và những gì gửi cho agent.',
                'Applies to the Overview, the Differences and what is sent to the agent.',
              )
            )}
          </small>
        </p>
      </section>
      <section>
        <h2>
          {L('Request sẽ gửi', 'The request to send')}
          {calls > 1 && ` · ${L('lần', 'call')} 1/${n(calls)}`}
        </h2>
        <label>
          {L('Lời dặn thêm cho agent', 'Extra instruction for the agent')}
          <textarea
            rows={2}
            value={note2}
            placeholder={L('Viết explanation bằng tiếng Việt.', 'Write every explanation in English.')}
            onChange={e => setNote2(e.target.value)}
          />
        </label>
        {!choice ? (
          <p>
            <small>
              {L('Chọn một agent ở ô bên phải để xem request.', 'Choose an agent on the right to see the request.')}
            </small>
          </p>
        ) : previewError ? (
          <p role="alert" className="note bad">
            {say(previewError)}
          </p>
        ) : !preview ? (
          <p>
            <small>{L('Đang dựng request…', 'Building the request…')}</small>
          </p>
        ) : (
          <>
            {preview.command && (
              <>
                <p>
                  <small>
                    {L('Lệnh chạy trong một thư mục trống', 'The command, run in an empty folder')}
                    {preview.command.systemFile
                      ? `, ${L('có file', 'with the file')} ${preview.command.systemFile}`
                      : ''}
                    {preview.command.env.length
                      ? `, ${L('biến môi trường', 'environment')} ${preview.command.env.join(', ')}=1`
                      : ''}
                    . {L('Lời hỏi đi qua stdin', 'The prompt goes through stdin')} ({preview.command.stdin}).
                  </small>
                </p>
                <pre tabIndex={0} aria-label={L('Lệnh', 'Command')}>
                  {preview.command.line}
                </pre>
              </>
            )}
            <p>
              <small>
                {L('Chỉ dẫn hệ thống', 'System instruction')} · ≈ {n(preview.inputTokens)}{' '}
                {L('token vào, tính cả phần công cụ tự thêm', 'input tokens, with what the tool adds')}
              </small>
            </p>
            <pre tabIndex={0} aria-label={L('Chỉ dẫn hệ thống', 'System instruction')}>
              {preview.system}
            </pre>
            <p>
              <small>{L('Nội dung', 'Content')}</small>
            </p>
            <pre tabIndex={0} aria-label={L('Nội dung request', 'Request content')}>
              {preview.content}
            </pre>
            <div className="row">
              <button
                onClick={() =>
                  void copyText(
                    `${preview.command ? `${preview.command.line}\n\n` : ''}${preview.system}\n\n${preview.content}`,
                  ).then(() => done(['Đã sao chép request.', 'Request copied.']), failed)
                }
              >
                {L('Sao chép request', 'Copy the request')}
              </button>
            </div>
          </>
        )}
      </section>
      <section>
        <div className="row">
          <h2>{L('Nhật ký gọi AI', 'AI call log')}</h2>
          {!!log.length && (
            <button
              onClick={() => {
                setLog([]);
                keep(LOG, []);
              }}
            >
              {L('Xoá nhật ký', 'Clear the log')}
            </button>
          )}
        </div>
        {log.length ? (
          <div className="scroll-x">
            <table className="calls">
              <thead>
                <tr>
                  <th>{L('Lúc', 'When')}</th>
                  <th>Model</th>
                  <th>{L('Mức', 'Level')}</th>
                  <th>{L('Chỗ', 'Items')}</th>
                  <th>{L('Vào', 'In')}</th>
                  <th>{L('Ra', 'Out')}</th>
                  <th>Reasoning</th>
                  <th>{L('Giây', 'Seconds')}</th>
                  <th>{L('Kết quả', 'Result')}</th>
                </tr>
              </thead>
              <tbody>
                {log.map((c, i) => (
                  <tr key={i} data-failed={!!c.error || undefined}>
                    <td>{when(c.at)}</td>
                    <td>
                      {c.provider}/{c.model}
                    </td>
                    <td>{c.effort || '–'}</td>
                    <td>{n(c.items)}</td>
                    <td>{n(c.input)}</td>
                    <td>{n(c.output)}</td>
                    <td>{n(c.reasoning)}</td>
                    <td>
                      {(c.ms / 1000).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', { maximumFractionDigits: 1 })}
                    </td>
                    <td>{c.error ? say(c.error) : L('đạt', 'ok')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>
            <small>
              {L(
                'Chưa có lần gọi nào. Nhật ký chỉ ghi số liệu, không ghi nội dung prompt, và nằm trên máy này.',
                'No calls yet. The log keeps numbers only, never the text of a prompt, and stays on this computer.',
              )}
            </small>
          </p>
        )}
      </section>
      <section>
        <h2>{L('Xuất', 'Export')}</h2>
        <div className="row">
          <button
            onClick={() =>
              save(
                `${fileName(names[0])}-vs-${fileName(names[1])}.patch`,
                'text/x-diff',
                patchText(a, b, names[0], names[1]),
              )
            }
          >
            {L('Xuất .patch', 'Export .patch')}
          </button>
          <button
            onClick={() => save(`${fileName(names[0])}-vs-${fileName(names[1])}.json`, 'application/json', report())}
          >
            {L('Xuất báo cáo JSON', 'Export a JSON report')}
          </button>
          <button
            onClick={() =>
              void copyText(
                `A ${result.left.contentHash}  ${names[0]}\nB ${result.right.contentHash}  ${names[1]}`,
              ).then(() => done(['Đã chép SHA-256.', 'SHA-256 copied.']), failed)
            }
          >
            {L('Chép SHA-256 của A và B', 'Copy the SHA-256 of A and B')}
          </button>
        </div>
        <p>
          <small>
            {L(
              'File .patch đọc được bằng git apply. Báo cáo JSON có các chỗ khác biệt, ngưỡng ghép, mã SHA-256 và câu trả lời của agent nếu đã hỏi.',
              'git apply reads the .patch file. The JSON report holds the differences, the pairing threshold, the SHA-256 codes and the agent’s answers if you asked.',
            )}
          </small>
        </p>
      </section>
    </div>
  );
}
