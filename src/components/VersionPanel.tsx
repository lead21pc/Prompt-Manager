import React, { useEffect, useMemo, useState } from 'react';
import { PhysicalDiff } from './PhysicalDiff';
import InstallationPanel from './InstallationPanel';
import { api } from '../api';
import { AREAS, toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import {
  PLATFORMS,
  PROMPT_TARGET,
  deploymentTargets,
  detectPlatform,
  joinTarget,
  measure,
  splitTarget,
  targetLimit,
} from '../instruction-platforms';
import { lineageOrder, suggestKind, suggestLabel } from '../version-lineage';
import type { DocumentKind } from '../document-kind';
import type { CoreReport, InstructionVersion, VersionName, VersionStatus } from '../version-types';
import type { DocumentComparison, WorkspaceDocument } from '../workspace-types';

const STATUS: Record<VersionStatus, Pair> = {
  active: ['Đang dùng', 'In use'],
  experiment: ['Đang thử', 'Trying out'],
  archived: ['Đã thay', 'Replaced'],
  rejected: ['Đã bỏ', 'Rejected'],
};
const FILE = {
  same: ['file vẫn giống bản này', 'the file still matches'],
  changed: ['file đã sửa tiếp', 'the file has changed since'],
  missing: ['file không còn', 'the file is gone'],
} as const;
const areaOf = (id: string): DocumentKind =>
  id === PROMPT_TARGET
    ? 'prompt'
    : PLATFORMS.find(p => p.id === id.split(':')[0])?.surface === 'file'
      ? 'agents'
      : 'ci';
const targetsOf = (area: DocumentKind) =>
  area === 'prompt' ? [{ id: PROMPT_TARGET, name: 'Prompt' }] : deploymentTargets.filter(t => areaOf(t.id) === area);
/** "FTH_CI_version_v3.4.md" → "FTH": what is left of the name without its version and the usual words. */
const suggestLine = (path: string) =>
  path
    .split(/[\\/]/)
    .at(-1)!
    .replace(/\.[^.]+$/, '')
    .replace(/[\s_.-]*(v|rev)\s?\d.*$/i, '')
    .replace(/[\s_-]+(ci|version|instructions?|prompt)(?=[\s_-]|$)/gi, '')
    .replace(/[_#]+/g, ' ')
    .trim()
    .slice(0, 60);

/** Named versions of the area you are in. Registering reads the file; nothing here writes to it. */
export default function VersionPanel({
  visible,
  workspaceId,
  documents,
  opened,
  kind,
  initialChosen = '',
  onSelected,
}: {
  visible: boolean;
  workspaceId: string;
  documents: WorkspaceDocument[];
  opened?: string;
  kind?: DocumentKind;
  initialChosen?: string;
  onSelected?: (version: InstructionVersion | null) => void;
}) {
  const { L, say, n, when, area: appArea, adv, limits } = useUi(),
    area = kind || appArea;
  const [versions, setVersions] = useState<InstructionVersion[]>([]),
    [everywhere, setEverywhere] = useState<VersionName[]>([]);
  const [chosen, setChosen] = useState(initialChosen),
    [ticked, setTicked] = useState<string[]>([]),
    [error, setError] = useState<Message>(''),
    [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CoreReport | null>(null),
    [diff, setDiff] = useState<{ data: DocumentComparison; names: [string, string] } | null>(null);
  const files = documents.filter(d => !d.missing && (!d.kind || d.kind === area));
  const [form, setForm] = useState<{
    documentId: string;
    label: string;
    target: string;
    line: string;
    status: VersionStatus;
  } | null>(null);
  const shown = useMemo(() => versions.filter(v => areaOf(splitTarget(v.target).id) === area), [versions, area]);
  const lines = useMemo(
    () =>
      [...new Set(shown.map(v => v.target))].map(target => ({
        target,
        rows: lineageOrder(shown.filter(v => v.target === target)),
      })),
    [shown],
  );
  const current = shown.find(v => v.id === chosen);
  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function take(list: InstructionVersion[]) {
    setVersions(list);
    setEverywhere(await api<VersionName[]>('/versions/all'));
  }
  useEffect(() => {
    setVersions([]);
    setChosen(initialChosen);
    setForm(null);
  }, [workspaceId]);
  useEffect(() => {
    onSelected?.(current?.workspaceId === workspaceId ? current : null);
  }, [current?.id, current?.revisionId, workspaceId]);
  useEffect(() => {
    if (visible && workspaceId)
      void act(async () => take(await api<InstructionVersion[]>(`/versions?workspaceId=${workspaceId}`)));
  }, [visible, workspaceId, documents]);
  useEffect(() => {
    setTicked([]);
    setDiff(null);
    setForm(null);
  }, [workspaceId, area]);
  useEffect(() => {
    if (!current && shown.length) setChosen((shown.find(v => v.status === 'active') || shown.at(-1)!).id);
  }, [shown, current]);
  useEffect(() => {
    let live = true;
    setReport(null);
    if (current?.coreId)
      api<CoreReport>(`/versions/${current.id}/core?workspaceId=${workspaceId}`).then(
        r => {
          if (live) setReport(r);
        },
        e => {
          if (live) setError(toMessage(e));
        },
      );
    return () => {
      live = false;
    };
  }, [current, everywhere]);
  const lineName = (target: string) => {
    const { name, line } = splitTarget(target);
    return line ? `${line} · ${name}` : name || target;
  };
  const patch = (body: Record<string, unknown>) =>
    act(async () => take(await api(`/versions/${current!.id}`, { workspaceId, ...body }, 'PATCH')));
  const compare = (
    a: Pick<VersionName, 'revisionId' | 'label' | 'target'>,
    b: Pick<VersionName, 'revisionId' | 'label' | 'target'>,
  ) =>
    act(async () => {
      const data = await api<DocumentComparison>('/diff', {
        left: { kind: 'revision', revisionId: a.revisionId },
        right: { kind: 'revision', revisionId: b.revisionId },
      });
      setDiff({ data, names: [a, b].map(v => `${v.label} · ${lineName(v.target)}`) as [string, string] });
    });
  function begin(id = files.some(d => d.id === opened) ? opened! : files[0]?.id) {
    const doc = documents.find(d => d.id === id);
    if (!doc) return;
    const line = suggestLine(doc.relativePath),
      platform = detectPlatform(doc.relativePath),
      like = shown.find(v => v.documentId === id) || shown.find(v => splitTarget(v.target).line === line);
    setForm(previous => ({
      documentId: id!,
      label: suggestLabel(doc.relativePath) || '',
      status: previous?.status || 'active',
      target: like
        ? splitTarget(like.target).id
        : previous?.target || targetsOf(area).find(t => t.id.split(':')[0] === platform)?.id || targetsOf(area)[0].id,
      line: like ? splitTarget(like.target).line : line,
    }));
  }
  const register = () =>
    act(async () => {
      const doc = documents.find(d => d.id === form!.documentId)!,
        before = new Set(versions.map(v => v.id));
      const list = await api<InstructionVersion[]>('/versions', {
        workspaceId,
        target: joinTarget(form!.target, form!.line),
        status: form!.status,
        suggestParents: true,
        items: [
          { documentId: doc.id, expectedHash: doc.currentHash, label: form!.label, kind: suggestKind(form!.label) },
        ],
      });
      await take(list);
      setChosen(list.find(v => !before.has(v.id))?.id || '');
      setForm(null);
    });
  const limit = current && targetLimit(splitTarget(current.target).id, limits);
  const cores = everywhere.filter(
    v => v.id !== current?.id && !(v.workspaceId === current?.workspaceId && v.target === current?.target),
  );
  const pick = ticked.map(id => shown.find(v => v.id === id)).filter(v => !!v) as InstructionVersion[];
  return (
    <section aria-label={L('Cây phiên bản', 'Version tree')} className="stack">
      {error && (
        <p role="alert" className="note bad">
          {say(error)}
        </p>
      )}
      <div className="two even">
        <div className="box">
          <div className="head">
            <h2>{say(AREAS[area].name)}</h2>
            <button
              disabled={busy || pick.length !== 2}
              title={L('Đánh dấu hai phiên bản trong danh sách', 'Tick two versions in the list')}
              onClick={() => void compare(pick[0], pick[1])}
            >
              {L('So hai bản', 'Compare two')}
            </button>
            <button
              className="go"
              disabled={busy || !files.length}
              aria-expanded={!!form}
              onClick={() => (form ? setForm(null) : begin())}
            >
              {L('Ghi phiên bản', 'Record a version')}
            </button>
          </div>
          {form && (
            <form
              className="pad tight"
              aria-label={L('Ghi phiên bản', 'Record a version')}
              onSubmit={e => {
                e.preventDefault();
                void register();
              }}
            >
              <label>
                File
                <select
                  aria-label={L('File của phiên bản', 'File of the version')}
                  value={form.documentId}
                  onChange={e => begin(e.target.value)}
                >
                  {files.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.relativePath}
                    </option>
                  ))}
                </select>
              </label>
              <div className="row">
                <label>
                  {L('Tên phiên bản', 'Version name')}
                  <input
                    aria-label={L('Tên phiên bản', 'Version name')}
                    placeholder="v1.0"
                    maxLength={100}
                    value={form.label}
                    onChange={e => setForm({ ...form, label: e.target.value })}
                  />
                </label>
                <label>
                  {area === 'prompt'
                    ? L('Tên prompt', 'Prompt name')
                    : L('Dự án hoặc bộ (không bắt buộc)', 'Project or set (optional)')}
                  <input
                    aria-label={L('Dòng phiên bản', 'Version line')}
                    maxLength={60}
                    value={form.line}
                    onChange={e => setForm({ ...form, line: e.target.value })}
                  />
                </label>
              </div>
              <div className="row">
                {area !== 'prompt' && (
                  <label>
                    {L('Dùng ở', 'Used in')}
                    <select
                      aria-label={L('Dùng ở', 'Used in')}
                      value={form.target}
                      onChange={e => setForm({ ...form, target: e.target.value })}
                    >
                      {targetsOf(area).map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {L('Trạng thái', 'Status')}
                  <select
                    aria-label={L('Trạng thái khi ghi', 'Status when recorded')}
                    value={form.status}
                    onChange={e => setForm({ ...form, status: e.target.value as VersionStatus })}
                  >
                    {Object.entries(STATUS).map(([id, name]) => (
                      <option key={id} value={id}>
                        {say(name)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="row">
                <button
                  className="go"
                  disabled={busy || !form.label.trim() || (area === 'prompt' && !form.line.trim())}
                >
                  {L('Ghi bản này', 'Record it')}
                </button>
                <small>
                  {L(
                    'App giữ nguyên văn file ở lúc này. File không bị sửa.',
                    'The app keeps the exact text of the file as it is now. The file is not changed.',
                  )}
                </small>
              </div>
            </form>
          )}
          {!shown.length && !form && (
            <p className="pad">
              {files.length
                ? L(
                    'Chưa có phiên bản nào ở khu này. Bấm “Ghi phiên bản” để đặt tên cho một file đang có, ví dụ v1.0.',
                    'No versions in this area yet. Press “Record a version” to name a file you have, for example v1.0.',
                  )
                : L(
                    'Khu này chưa có file. Mở thư mục hoặc tạo file trước.',
                    'This area has no files. Open a folder or create a file first.',
                  )}
            </p>
          )}
          {lines.map(({ target, rows }) => (
            <div key={target} className="line">
              <h3>{lineName(target)}</h3>
              <ul>
                {rows.map(({ version: v, depth }) => (
                  <li key={v.id} style={{ marginLeft: `${depth * 26}px` }} data-status={v.status}>
                    <input
                      type="checkbox"
                      aria-label={`${L('Đánh dấu', 'Tick')} ${v.label}`}
                      checked={ticked.includes(v.id)}
                      onChange={e =>
                        setTicked(e.target.checked ? [...ticked, v.id].slice(-2) : ticked.filter(id => id !== v.id))
                      }
                    />
                    <button aria-current={v.id === chosen ? 'true' : undefined} onClick={() => setChosen(v.id)}>
                      <strong>{v.label}</strong>
                      <span className={`tag ${v.status === 'active' ? 'ok' : ''}`}>{say(STATUS[v.status])}</span>
                      <small>
                        {v.file !== 'same' ? say(FILE[v.file]) : ''}
                        {v.relation === 'distilled' && ` ${L('bản rút gọn', 'shortened')}`}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {current ? (
          <div className="box pad" data-testid="version-detail">
            <div className="head bare">
              <h2>
                {current.label} · {lineName(current.target)}
              </h2>
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      L(
                        'Xóa tên phiên bản này? Nội dung đã giữ và file không bị xóa.',
                        'Remove this version name? The kept text and the file are not deleted.',
                      ),
                    )
                  )
                    void act(async () => take(await api(`/versions/${current.id}`, { workspaceId }, 'DELETE')));
                }}
              >
                {L('Xóa', 'Remove')}
              </button>
            </div>
            <p>
              {current.relativePath}: {say(FILE[current.file])}. {L('Ghi lúc', 'Recorded')} {when(current.createdAt)}
              {current.stats &&
                limit &&
                `. ${n(limit.unit === 'chars' ? current.stats.pasteChars : current.stats.lineBreaks)}/${n(limit.max)} ${limit.unit === 'chars' ? L('ký tự', 'characters') : L('dòng', 'lines')}`}
            </p>
            <div className="row">
              <label>
                {L('Trạng thái', 'Status')}
                <select
                  aria-label={L('Trạng thái', 'Status')}
                  disabled={busy}
                  value={current.status}
                  onChange={e => void patch({ status: e.target.value })}
                >
                  {Object.entries(STATUS).map(([id, name]) => (
                    <option key={id} value={id}>
                      {say(name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {L('Bản trước', 'Previous version')}
                <select
                  aria-label={L('Bản trước', 'Previous version')}
                  disabled={busy}
                  value={current.parentId || ''}
                  onChange={e => void patch({ parentId: e.target.value || null })}
                >
                  <option value="">{L('Không có', 'None')}</option>
                  {shown
                    .filter(v => v.id !== current.id)
                    .map(v => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {lineName(v.target)}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            {current.parentId && current.parentBasis === 'suggested' && (
              <p className="note">
                {L(
                  'Bản trước do app đoán theo số phiên bản.',
                  'The previous version was guessed from the version numbers.',
                )}{' '}
                <button disabled={busy} onClick={() => void patch({ parentId: current.parentId })}>
                  {L('Đúng rồi', 'That is right')}
                </button>
              </p>
            )}
            {adv && (
              <label>
                {L('Quan hệ với bản trước', 'Relation to the previous version')}
                <select
                  disabled={busy}
                  value={current.relation}
                  onChange={e => void patch({ relation: e.target.value })}
                >
                  <option value="succeeds">{L('Bản tiếp theo', 'Next version')}</option>
                  <option value="distilled">{L('Rút gọn cho giới hạn khác', 'Shortened for another limit')}</option>
                </select>
              </label>
            )}
            <div className="row">
              {current.parentId && versions.some(v => v.id === current.parentId) && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void compare(
                      versions.find(v => v.id === current.parentId)!,
                      current,
                    )
                  }
                >
                  {L('So với bản trước', 'Compare with the previous')}
                </button>
              )}
              {area !== 'agents' && (
                <button
                  disabled={busy}
                  onClick={() =>
                    void act(async () => take(await api(`/versions/${current.id}/deployed`, { workspaceId })))
                  }
                >
                  {L('Tôi vừa dán bản này lên nền tảng', 'I just pasted this into the platform')}
                </button>
              )}
              {current.deployedAt && (
                <small>
                  {L('Dán lần cuối', 'Last pasted')}: {when(current.deployedAt)}
                </small>
              )}
            </div>
            <hr />
            <InstallationPanel key={current.id} version={current} />
            <hr />
            <label>
              {L('Phần core lấy từ', 'Core taken from')}
              <select
                aria-label={L('Phần core lấy từ', 'Core taken from')}
                disabled={busy}
                value={current.coreId || ''}
                onChange={e => void patch({ coreId: e.target.value || null })}
              >
                <option value="">{L('Không ghi', 'Not recorded')}</option>
                {cores.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.label} · {lineName(v.target)} · {v.relativePath}
                  </option>
                ))}
              </select>
            </label>
            {!current.coreId && (
              <p>
                <small>
                  {L(
                    'Dành cho bản viết dựa trên một bộ luật khác, ví dụ CI của dự án lấy core từ Global. Bản nguồn cần được ghi phiên bản trước, ở bất kỳ thư mục nào.',
                    'For a version built on another rule set, such as a project CI that took its core from your global one. Record the source as a version first, in any folder.',
                  )}
                </small>
              </p>
            )}
            {report && (
              <div data-testid="core-report" className="stack tightly">
                <p className={report.latest ? 'note' : ''}>
                  {report.latest
                    ? L(
                        `Core đã lệch: bản này lấy từ ${report.core.label}, còn dòng đó giờ dùng ${report.latest.label}.`,
                        `The core has moved on: this version took it from ${report.core.label}, and that line now uses ${report.latest.label}.`,
                      )
                    : L(
                        `${report.core.label} vẫn là bản core mới nhất của dòng đó.`,
                        `${report.core.label} is still the newest core in its line.`,
                      )}
                </p>
                <p>
                  {L(
                    `Giữ nguyên văn ${n(report.kept)}/${n(report.total)} câu của core.`,
                    `${n(report.kept)} of ${n(report.total)} core sentences are here word for word.`,
                  )}{' '}
                  <small>
                    {report.kept * 5 < report.total
                      ? L(
                          'Phần lớn core đã được viết lại bằng lời khác, nên con số này không nói lên điều gì về ý nghĩa. Hãy đọc phần so sánh.',
                          'Most of the core was reworded, so this number says nothing about meaning. Read the comparison instead.',
                        )
                      : L(
                          'Câu không khớp có thể đã được viết lại chứ chưa chắc bị mất.',
                          'A sentence that does not match may have been reworded, not lost.',
                        )}
                  </small>
                </p>
                <div className="row">
                  <button disabled={busy} onClick={() => void compare(report.core, current)}>
                    {L('So với core đã lấy', 'Compare with the borrowed core')}
                  </button>
                  {report.latest && (
                    <button disabled={busy} onClick={() => void compare(report.core, report.latest!)}>
                      {L('Core đã đổi gì', 'What changed in the core')}
                    </button>
                  )}
                </div>
                {(
                  [
                    [report.pending, L('Core mới có, bản này chưa có', 'New in the core, not here yet')],
                    [
                      report.missing,
                      L('Core đã lấy có, bản này không còn nguyên văn', 'In the borrowed core, not here word for word'),
                    ],
                  ] as const
                ).map(
                  ([list, title]) =>
                    !!list.length && (
                      <details key={title}>
                        <summary>
                          {title} ({n(list.length)})
                        </summary>
                        <ul className="plain">
                          {list.slice(0, 100).map(line => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </details>
                    ),
                )}
              </div>
            )}
            <label>
              {L('Ghi chú', 'Note')}
              <textarea
                key={current.id}
                className="short"
                aria-label={L('Ghi chú phiên bản', 'Version note')}
                maxLength={4000}
                defaultValue={current.note}
                onBlur={e => {
                  if (e.target.value !== current.note) void patch({ note: e.target.value });
                }}
              />
            </label>
            {!!current.runtime.length && (
              <p>
                <small>
                  {L('Có bằng chứng chạy thử trong', 'Test evidence recorded in')} {n(current.runtime.length)}{' '}
                  {L('mục nhật ký đã duyệt.', 'accepted changelog entries.')}
                </small>
              </p>
            )}
          </div>
        ) : (
          <p className="box pad">
            {L(
              'Chọn một phiên bản để xem bản trước, core và ghi chú của nó.',
              'Choose a version to see its previous version, core and note.',
            )}
          </p>
        )}
      </div>
      {diff && (
        <div className="box" data-testid="version-diff">
          <PhysicalDiff
            diff={diff.data}
            heads={[<p key="a">{diff.names[0]}</p>, <p key="b">{diff.names[1]}</p>]}
            actions={<button onClick={() => setDiff(null)}>{L('Đóng', 'Close')}</button>}
          />
        </div>
      )}
    </section>
  );
}
