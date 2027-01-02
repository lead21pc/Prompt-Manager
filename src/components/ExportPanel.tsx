import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { buildExports, EXPORTS, EXPORTS_CHECKED_AT, exportProblems, sourceFields } from '../export-formats';
import type { ExportFormat } from '../export-formats';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import { keep, stored } from '../storage';
import { usePlugins, worker } from '../plugin-host';
import { live, PLUGIN_LIMITS, textOf } from '../plugin-types';
import type { PluginInfo } from '../plugin-types';

type Planned = { folder: string; files: { format: string; path: string; status: 'new' | 'written' | 'exists' }[] };
const FOLDER = 'prompt-manager-export-folder',
  FORMATS = 'prompt-manager-export-formats';

/** Writes the saved file where each chosen tool reads its rules. It shows what will be written first and never replaces a file. */
export default function ExportPanel({
  documentId,
  relativePath,
  text,
  dirty,
  workspaceRoot,
  exported,
}: {
  documentId: string;
  relativePath: string;
  text: string;
  dirty: boolean;
  workspaceRoot?: string;
  exported: (folder: string) => void;
}) {
  const { L, say, n, adv, lang } = useUi();
  const formatters = usePlugins().plugins.filter(p => live(p, 'export')),
    [chosen, setChosen] = useState<string[]>([]);
  const picked = formatters.filter(p => chosen.includes(p.manifest.id));
  const own = useMemo(() => sourceFields(text, relativePath), [documentId]);
  const [folder, setFolder] = useState(() => stored(FOLDER, '') || workspaceRoot || ''),
    [formats, setFormats] = useState<ExportFormat[]>(() => stored(FORMATS, ['agents-md']));
  const [name, setName] = useState(own.name),
    [description, setDescription] = useState(own.description);
  const [plan, setPlan] = useState<Planned | null>(null),
    [error, setError] = useState<Message>(''),
    [done, setDone] = useState<Planned | null>(null),
    [busy, setBusy] = useState(false);
  const request = { formats, name, description },
    problems = exportProblems(request).filter(p => !(picked.length && /^Chọn ít nhất/.test(p[0])));
  const [made, setMade] = useState<{ id: string; content: string }[]>([]);
  const named =
      EXPORTS.some(e => formats.includes(e.id) && e.path('x') !== e.path('y')) ||
      picked.some(p => p.manifest.contributes.export!.path!.includes('{name}')),
    described = EXPORTS.some(e => formats.includes(e.id) && (e.skill || e.id === 'cursor'));
  const body = { documentId, folder: folder.trim(), ...request, plugins: made };
  // A plugin format is made by the plugin, in its hidden frame, from the saved text.
  const make = (p: PluginInfo) =>
    worker(p)
      .then(b => b.request<unknown>('export', { text, path: relativePath, name, description }))
      .then(content => {
        if (typeof content !== 'string' || content.length > PLUGIN_LIMITS.text)
          throw new Error(`${textOf(p.manifest.name, lang)}: plugin không trả về văn bản để xuất.`);
        return { id: p.manifest.id, content };
      });
  useEffect(() => {
    // What would be written, asked again a moment after each change.
    setPlan(null);
    setDone(null);
    setError('');
    if (problems.length || !folder.trim()) return;
    let current = true;
    const wait = setTimeout(
      () =>
        void Promise.all(picked.map(make))
          .then(list => {
            if (!current) return;
            setMade(list);
            return api<Planned>('/export', { ...body, plugins: list, dry: true }).then(p => {
              if (current) setPlan(p);
            });
          })
          .catch(e => {
            if (current) setError(toMessage(e));
          }),
      250,
    );
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [folder, formats.join(), chosen.join(), formatters.map(p => p.hash).join(), name, description, text]);
  const toggle = (id: ExportFormat) => {
    const next = formats.includes(id) ? formats.filter(f => f !== id) : [...formats, id];
    setFormats(next);
    keep(FORMATS, next);
  };
  const fresh = plan?.files.filter(f => f.status === 'new').length || 0;
  async function write() {
    setBusy(true);
    setError('');
    try {
      const result = await api<Planned>('/export', body);
      keep(FOLDER, folder.trim());
      setDone(result);
      setPlan(null);
      exported(result.folder);
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const choose = window.promptManagerDesktop && (
    <button
      onClick={async () => {
        const picked = await window.promptManagerDesktop!.chooseWorkspace();
        if (picked) setFolder(picked);
      }}
    >
      {L('Chọn thư mục…', 'Choose a folder…')}
    </button>
  );
  return (
    <section className="box export" aria-label={L('Xuất', 'Export')}>
      <div className="bar">
        <strong>{L('Xuất ra chỗ công cụ đọc', 'Export to where each tool reads it')}</strong>
        <small>
          {L(
            'Ghi bản đã lưu. Không bao giờ ghi đè: file đã có được giữ nguyên.',
            'Writes the saved file. Never replaces anything: a file already there is kept.',
          )}
        </small>
      </div>
      <div className="pad stack">
        <div className="row">
          <label style={{ flex: 1 }}>
            {L('Thư mục dự án', 'Project folder')}
            <input
              aria-label={L('Thư mục xuất', 'Export folder')}
              placeholder={L('Dán đường dẫn thư mục', 'Paste a folder path')}
              value={folder}
              onChange={e => setFolder(e.target.value)}
            />
          </label>
          {choose}
          {workspaceRoot && folder !== workspaceRoot && (
            <button onClick={() => setFolder(workspaceRoot)}>{L('Thư mục đang mở', 'The open folder')}</button>
          )}
        </div>
        <fieldset className="formats">
          <legend>{L('Xuất cho', 'Export for')}</legend>
          {EXPORTS.map(e => (
            <label key={e.id}>
              <input type="checkbox" checked={formats.includes(e.id)} onChange={() => toggle(e.id)} />
              <span>
                <b>{e.name}</b> <code>{e.path(name || L('tên', 'name'))}</code>
                <small>{say(e.reads)}</small>
              </span>
            </label>
          ))}
          {formatters.map(p => (
            <label key={p.manifest.id}>
              <input
                type="checkbox"
                checked={chosen.includes(p.manifest.id)}
                onChange={() =>
                  setChosen(c =>
                    c.includes(p.manifest.id) ? c.filter(x => x !== p.manifest.id) : [...c, p.manifest.id],
                  )
                }
              />
              <span>
                <b>{textOf(p.manifest.contributes.export!.title, lang)}</b>{' '}
                <code>{p.manifest.contributes.export!.path!.replace(/\{name\}/g, name || L('tên', 'name'))}</code>
                <small>
                  {L('Plugin', 'Plugin')} · {textOf(p.manifest.name, lang)}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
        {named && (
          <label>
            {L('Tên', 'Name')}
            <input
              aria-label={L('Tên skill hoặc rule', 'Skill or rule name')}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
        )}
        {described && (
          <label>
            {L(
              'Mô tả: agent đọc câu này để biết khi nào dùng',
              'Description: the agent reads it to know when to use this',
            )}
            <textarea
              aria-label={L('Mô tả', 'Description')}
              rows={2}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
            <small>
              {n(description.length)}/{n(1024)}
            </small>
          </label>
        )}
        {problems.map(p => (
          <p key={p[0]} className="note bad">
            {say(p)}
          </p>
        ))}
        {dirty && (
          <p className="note">
            {L(
              'Có thay đổi chưa lưu; chỉ bản đã lưu được xuất.',
              'There are unsaved changes; only the saved file is exported.',
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="note bad">
            {say(error)}
          </p>
        )}
        {(done || plan) && (
          <ul className="planned" aria-label={done ? L('Đã xuất', 'Exported') : L('Sẽ ghi', 'Will write')}>
            {(done || plan)!.files.map(f => (
              <li key={f.format} data-status={f.status}>
                <code>{f.path}</code>{' '}
                <small>
                  {f.status === 'new'
                    ? L('file mới', 'new file')
                    : f.status === 'written'
                      ? L('đã ghi', 'written')
                      : L('đã có, giữ nguyên', 'already there, kept')}
                </small>
              </li>
            ))}
          </ul>
        )}
        {done && (
          <p role="status">
            {L(
              `Đã ghi ${n(done.files.filter(f => f.status === 'written').length)} file vào ${done.folder}.`,
              `Wrote ${n(done.files.filter(f => f.status === 'written').length)} files into ${done.folder}.`,
            )}
          </p>
        )}
        {adv && !problems.length && (
          <details>
            <summary>{L('Xem nội dung sẽ ghi', 'See what will be written')}</summary>
            {buildExports(text, relativePath, request).map(f => (
              <div key={f.format}>
                <small>{f.path}</small>
                <pre>{f.content}</pre>
              </div>
            ))}
            {made.map(m => (
              <div key={m.id}>
                <small>{m.id}</small>
                <pre>{m.content}</pre>
              </div>
            ))}
          </details>
        )}
        <div className="row">
          <button className="go" disabled={busy || !plan || !fresh} onClick={() => void write()}>
            {fresh
              ? L(`Xuất ${n(fresh)} file`, `Export ${n(fresh)} ${fresh === 1 ? 'file' : 'files'}`)
              : L('Xuất', 'Export')}
          </button>
          <small>
            {L(
              `Vị trí kiểm theo trang của từng hãng ngày ${EXPORTS_CHECKED_AT}.`,
              `Places checked against each vendor's pages on ${EXPORTS_CHECKED_AT}.`,
            )}
          </small>
        </div>
      </div>
    </section>
  );
}
