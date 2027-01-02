import React, { useEffect, useState } from 'react';
import { request } from '../api';
import { keep, stored } from '../storage';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { UpdateCheck, UpdateResult } from '../../backend/updates';

const AUTO = 'pm-update-auto',
  LAST = 'pm-update-last',
  DAY = 24 * 3600 * 1000;
export const hasUpdate = (c: UpdateCheck | null) =>
  !!c && (c.source === 'git' ? c.behind > 0 : c.source === 'release' && !!c.latest);
const check = (fetch: boolean) => request<UpdateCheck>(`/api/update${fetch ? '?fetch=1' : ''}`);

/** Asks GitHub at most once a day when the app opens, if the person lets it. Nothing is downloaded until they press Update. */
export function useUpdates() {
  const [state, setState] = useState<UpdateCheck | null>(null);
  useEffect(() => {
    let live = true;
    const due = stored<boolean>(AUTO, true) && Date.now() - Number(stored<number>(LAST, 0)) > DAY;
    check(false)
      .then(known => {
        if (!live) return;
        setState(known);
        if (due && known.source !== 'none')
          return check(true).then(found => {
            keep(LAST, Date.now());
            if (live) setState(found);
          });
      })
      .catch(() => {
        /* the panel shows the error when asked */
      });
    return () => {
      live = false;
    };
  }, []);
  return [state, setState] as const;
}

export function UpdatePanel({ state, setState }: { state: UpdateCheck | null; setState: (c: UpdateCheck) => void }) {
  const { L, say, n, when } = useUi();
  const [busy, setBusy] = useState(false),
    [auto, setAuto] = useState(() => stored<boolean>(AUTO, true)),
    [note, setNote] = useState<Message>(''),
    [done, setDone] = useState<UpdateResult | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNote('');
    try {
      await action();
    } catch (e) {
      setNote(toMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const find = () =>
    run(async () => {
      setDone(null);
      const found = await check(true);
      keep(LAST, Date.now());
      setState(found);
    });
  const take = () =>
    run(async () => {
      const result = await request<UpdateResult>('/api/update', {});
      setDone(result);
      setState(result.check);
    });
  const s = state;
  return (
    <section className="box pad updates" aria-label={L('Cập nhật', 'Updates')}>
      <h2>{L('Cập nhật', 'Updates')}</h2>
      {!s ? (
        <p>
          <small>{L('Đang đọc…', 'Reading…')}</small>
        </p>
      ) : s.source === 'none' ? (
        <>
          <p data-testid="running-version">
            {L('Gói tích hợp đang chạy', 'Running integrated build')}: <b>{s.version || '—'}</b>
          </p>
          <dl data-testid="workbench-baselines">
            <dt>{L('Nền Simple', 'Simple baseline')}</dt>
            <dd>0.5.0</dd>
            <dt>{L('Nền Advanced trước tích hợp', 'Advanced baseline before integration')}</dt>
            <dd>0.1.0-alpha.1</dd>
          </dl>
          <p>
            {s.version
              ? L(
                  'Kênh cập nhật của bản tích hợp chưa được cấu hình. Bản này không nhận bản phát hành của dòng legacy.',
                  'The integrated build has no configured update channel. It does not take releases from the legacy line.',
                )
              : L(
                  'Không đọc được thông tin phiên bản hoặc thư mục mã của bản đang chạy.',
                  'Version or source-folder information is unavailable for this copy.',
                )}
          </p>
        </>
      ) : (
        <>
          <p>
            {L('Bản đang chạy', 'Running')} <b>{s.version || '?'}</b>
            {s.source === 'git' ? (
              <>
                {' '}
                · commit <code>{s.commit}</code> · {L('nhánh', 'branch')} <code>{s.branch}</code>
                {s.upstream && (
                  <>
                    {' '}
                    {L('theo', 'following')} <code>{s.upstream}</code>
                  </>
                )}
              </>
            ) : (
              ` · ${L('tải về không kèm git', 'downloaded without git')}`
            )}
            .
          </p>
          <div className="row">
            <button className="go" disabled={busy} onClick={() => void find()}>
              {busy ? L('Đang hỏi GitHub…', 'Asking GitHub…') : L('Kiểm tra bản mới', 'Check for a new version')}
            </button>
            <label className="check">
              <input
                type="checkbox"
                checked={auto}
                onChange={e => {
                  setAuto(e.target.checked);
                  keep(AUTO, e.target.checked);
                }}
              />
              {L('Tự kiểm tra khi mở app, mỗi ngày một lần', 'Check when the app opens, once a day')}
            </label>
          </div>
          {'checkedAt' in s && !s.reached && (
            <p>
              <small>
                {L(
                  'Chưa hỏi được GitHub (chưa bấm kiểm tra, hoặc máy đang offline); thông tin dưới đây là những gì máy đã biết.',
                  'GitHub was not reached (not asked yet, or offline); what follows is what this computer already knew.',
                )}
              </small>
            </p>
          )}
          {'checkedAt' in s && s.reached && (
            <p>
              <small>
                {L('Đã hỏi GitHub lúc', 'Asked GitHub at')} {when(s.checkedAt)}.
              </small>
            </p>
          )}
          {s.source === 'git' && !s.upstream && (
            <p>
              {L(
                `Nhánh ${s.branch} không theo nhánh nào trên GitHub, nên app không biết bản mới nằm ở đâu.`,
                `Branch ${s.branch} follows no branch on GitHub, so the app does not know where a new version would be.`,
              )}
            </p>
          )}
          {s.source === 'git' &&
            s.upstream &&
            (s.behind ? (
              <>
                <p data-testid="update-available">
                  <b>
                    {L(
                      `GitHub có ${n(s.behind)} thay đổi mới`,
                      `GitHub has ${n(s.behind)} new ${s.behind === 1 ? 'change' : 'changes'}`,
                    )}
                  </b>
                  {s.incoming.length < s.behind
                    ? ` (${L(`${n(s.incoming.length)} thay đổi gần nhất`, `the latest ${n(s.incoming.length)}`)})`
                    : ''}
                  :
                </p>
                <ul className="incoming">
                  {s.incoming.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                {s.edited.length ? (
                  <p role="alert" className="note bad">
                    {L(
                      `Bạn đã sửa ${n(s.edited.length)} file trong mã của app (${s.edited.slice(0, 5).join(', ')}${s.edited.length > 5 ? '…' : ''}), nên app không cập nhật để khỏi ghi đè. Cất các sửa đổi đó bằng git (commit hoặc stash) rồi thử lại.`,
                      `You edited ${n(s.edited.length)} files of the app’s code (${s.edited.slice(0, 5).join(', ')}${s.edited.length > 5 ? '…' : ''}), so the app does not update and overwrite them. Keep those edits with git (commit or stash), then try again.`,
                    )}
                  </p>
                ) : s.ahead ? (
                  <p role="alert" className="note bad">
                    {L(
                      `Bản này có ${n(s.ahead)} commit riêng chưa có trên GitHub, nên app không tự gộp. Hãy gộp bằng git.`,
                      `This copy has ${n(s.ahead)} commits of its own that GitHub does not have, so the app does not merge by itself. Merge with git.`,
                    )}
                  </p>
                ) : (
                  <div className="row">
                    <button className="go" disabled={busy} onClick={() => void take()}>
                      {L('Cập nhật', 'Update')}
                    </button>
                    <small>
                      {L(
                        'Chỉ tiến lên theo GitHub; không đụng tới file nào bạn đã sửa.',
                        'Moves forward to GitHub only; nothing you edited is touched.',
                      )}
                    </small>
                  </div>
                )}
              </>
            ) : (
              <p>
                {L('Đang ở bản mới nhất.', 'This is the newest version.')}
                {s.ahead
                  ? ` ${L(`Bản này có thêm ${n(s.ahead)} commit riêng.`, `It also has ${n(s.ahead)} commits of its own.`)}`
                  : ''}
              </p>
            ))}
          {s.source === 'release' &&
            (s.latest ? (
              <p data-testid="update-available">
                <b>{L(`Có bản ${s.latest.version}`, `Version ${s.latest.version} is out`)}</b>.{' '}
                <a href={s.latest.url} target="_blank" rel="noreferrer">
                  {L('Mở trang tải trên GitHub', 'Open its page on GitHub')}
                </a>
                . {L('Tải về một thư mục mới.', 'Download it to a new folder.')}
              </p>
            ) : (
              s.reached && <p>{L('Đang ở bản mới nhất.', 'This is the newest version.')}</p>
            ))}
          {done?.updated && (
            <p role="status" className="note good">
              {L(
                `Đã cập nhật lên commit ${s.source === 'git' ? s.commit : ''}. Đóng app rồi mở lại bằng Capability-PromptManager.bat; lần mở đó app tự build lại.`,
                `Updated to commit ${s.source === 'git' ? s.commit : ''}. Close the app and open it again with Capability-PromptManager.bat; it rebuilds itself on that start.`,
              )}
            </p>
          )}
          {done && done.updated === false && done.reason === 'git' && (
            <p role="alert" className="note bad">
              {L('Git không cập nhật được', 'Git could not update')}: <code>{done.detail}</code>
            </p>
          )}
        </>
      )}
      {note && (
        <p role="alert" className="note bad">
          {say(note)}
        </p>
      )}
    </section>
  );
}
