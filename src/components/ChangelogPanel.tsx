import React, { useEffect, useRef, useState } from 'react';
import type { AIIntegrationState } from '../types';
import type { WorkspaceDocument } from '../workspace-types';
import type { ChangelogEntry, RecordedChange, ChangeEvidence, RuntimeVerification } from '../changelog-types';
import { api, request } from '../api';
import { toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import { entryMarkdown, runtimeLabels, runtimeSummary, structureSummary } from '../verification';
import { copyText } from './clipboard';

const statusLabels: Record<ChangelogEntry['status'], Pair> = {
  proposed: ['Đề xuất', 'Proposed'],
  accepted: ['Đã duyệt', 'Accepted'],
  rejected: ['Đã từ chối', 'Rejected'],
};
const label = (c: RecordedChange, when: (iso: string) => string) =>
  `${c.left.relativePath} → ${c.right.relativePath} · ${when(c.observedAt)}`;
function Evidence({ evidence }: { evidence: ChangeEvidence }) {
  const { L, say, when, adv, lang } = useUi();
  const c = evidence.change;
  return (
    <details>
      <summary>
        {L('Xem evidence', 'See the evidence')} · {label(c, when)}
        {!evidence.available ? ' · Evidence unavailable' : ''}
      </summary>
      {adv &&
        [c.left, c.right].map((s, i) => (
          <p key={i} className="tech">
            {i ? 'B' : 'A'}: {s.relativePath} ·{' '}
            {s.kind === 'current' ? L('CURRENT đã đóng băng', 'CURRENT, frozen') : `revision ${s.revisionId}`} ·{' '}
            {L('tài liệu', 'document')} {s.documentId} · SHA-256 {s.contentHash} ·{' '}
            {L('revision quan sát', 'revision observed')} {when(s.revisionObservedAt)} · snapshot revision{' '}
            {s.snapshotRevisionId}
          </p>
        ))}
      {evidence.stats &&
        [evidence.stats.left, evidence.stats.right].map((s, i) => (
          <p key={i} className="tech">
            {L('Kiểm tra cấu trúc', 'Structure check')} {i ? 'B' : 'A'}: {structureSummary(s, lang)}
          </p>
        ))}
      {evidence.error && (
        <p role="status" className="note">
          {say(evidence.error)}
        </p>
      )}
      {evidence.comparison?.facts.map(f => (
        <div key={f.id}>
          <small>
            A {f.oldRange ? `${f.oldRange.start}–${f.oldRange.end}` : '∅'} / B{' '}
            {f.newRange ? `${f.newRange.start}–${f.newRange.end}` : '∅'}
          </small>
          <div className="two even">
            {[false, true].map(after => (
              <pre key={String(after)} className={after ? 'add' : 'del'}>
                {evidence
                  .comparison!.rows.filter(r => r.factId === f.id && (after ? r.newLine : r.oldLine) !== undefined)
                  .map(r => (after ? r.newText : r.oldText))
                  .join('\n')}
              </pre>
            ))}
          </div>
        </div>
      ))}
    </details>
  );
}
function Entry({
  entry,
  update,
  attach,
  selected,
}: {
  entry: ChangelogEntry;
  update: (body: unknown) => Promise<void>;
  attach: () => Promise<void>;
  selected: number;
}) {
  const { L, say, when, adv, lang } = useUi();
  const [text, setText] = useState(entry.text),
    [date, setDate] = useState(entry.metadata.proposedHistoricalDate?.value || ''),
    [basis, setBasis] = useState(entry.metadata.proposedHistoricalDate?.basis || ''),
    [uncertainty, setUncertainty] = useState(entry.metadata.proposedHistoricalDate?.uncertainty || '');
  const [runtime, setRuntime] = useState<RuntimeVerification>(
      entry.metadata.runtime || { status: 'not-run', note: '' },
    ),
    [copied, setCopied] = useState<Message>('');
  useEffect(() => {
    setRuntime(entry.metadata.runtime || { status: 'not-run', note: '' });
    setCopied('');
  }, [entry]);
  useEffect(() => {
    setText(entry.text);
    setDate(entry.metadata.proposedHistoricalDate?.value || '');
    setBasis(entry.metadata.proposedHistoricalDate?.basis || '');
    setUncertainty(entry.metadata.proposedHistoricalDate?.uncertainty || '');
  }, [entry]);
  const editable = entry.status === 'proposed';
  const patch = (status: ChangelogEntry['status']) =>
    update({
      text,
      status,
      ...(runtime.status !== 'not-run' || entry.metadata.runtime ? { runtime } : {}),
      ...(date !== (entry.metadata.proposedHistoricalDate?.value || '') ||
      basis !== (entry.metadata.proposedHistoricalDate?.basis || '') ||
      uncertainty !== (entry.metadata.proposedHistoricalDate?.uncertainty || '')
        ? { proposedHistoricalDate: date ? { value: date, basis, uncertainty } : null }
        : {}),
    });
  const proposed = entry.metadata.proposedHistoricalDate,
    generation = entry.metadata.generation;
  return (
    <article data-testid="changelog-entry" data-status={entry.status} data-origin={entry.origin} className="box pad">
      <div className="row">
        <span className={`tag ${entry.status === 'accepted' ? 'ok' : entry.status === 'rejected' ? 'hot' : 'mark'}`}>
          {say(statusLabels[entry.status])}
        </span>
        <small>
          {entry.origin === 'manual' ? L('viết tay', 'written by hand') : L('model đề xuất', 'proposed by a model')} ·{' '}
          {L('tạo', 'created')} {when(entry.entryCreatedAt)}
          {entry.acceptedAt && (
            <>
              {' '}
              · {L('duyệt', 'accepted')} {when(entry.acceptedAt)}
            </>
          )}
        </small>
      </div>
      <textarea
        aria-label={L('Nội dung Entry', 'Entry text')}
        className="short"
        readOnly={!editable}
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <fieldset disabled={!editable}>
        <legend>{L('Ranh giới kiểm chứng', 'Verification boundary')}</legend>
        <label>
          {L('Hành vi của model', 'Model behaviour')}
          <select
            aria-label={L('Kiểm chứng hành vi', 'Behaviour check')}
            value={runtime.status}
            onChange={e => setRuntime({ ...runtime, status: e.target.value as RuntimeVerification['status'] })}
          >
            {Object.entries(runtimeLabels).map(([value, name]) => (
              <option key={value} value={value}>
                {say(name)}
              </option>
            ))}
          </select>
        </label>
        {runtime.status !== 'not-run' && (
          <label>
            {L('Môi trường, cách thử và kết quả', 'Environment, method and result')}
            <textarea
              aria-label={L('Ghi chú kiểm chứng hành vi', 'Behaviour note')}
              className="short"
              maxLength={4000}
              value={runtime.note}
              onChange={e => setRuntime({ ...runtime, note: e.target.value })}
            />
          </label>
        )}
        <p>
          <small>{runtimeSummary(entry.metadata.runtime, lang)}</small>
        </p>
      </fieldset>
      {(adv || proposed) && (
        <fieldset disabled={!editable}>
          <legend>{L('Ngày đề xuất', 'Proposed date')}</legend>
          <div className="row">
            <label>
              {L('Ngày', 'Date')}
              <input
                aria-label={L('Ngày đề xuất', 'Proposed date')}
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </label>
            <label>
              {L('Căn cứ', 'Basis')}
              <input
                aria-label={L('Căn cứ ngày', 'Basis for the date')}
                value={basis}
                onChange={e => setBasis(e.target.value)}
              />
            </label>
            <label>
              {L('Độ bất định', 'Uncertainty')}
              <input
                aria-label={L('Độ bất định ngày', 'Uncertainty about the date')}
                value={uncertainty}
                onChange={e => setUncertainty(e.target.value)}
              />
            </label>
          </div>
          <p>
            <small>
              {proposed
                ? L(
                    `${proposed.source === 'llm' ? 'Model' : 'Bạn'} đề xuất ngày ${proposed.value}; chưa xác minh.`,
                    `${proposed.source === 'llm' ? 'A model' : 'You'} proposed ${proposed.value}; not verified.`,
                  )
                : L('Ngày lịch sử: chưa xác minh.', 'Historical date: not verified.')}{' '}
              {L('Duyệt Entry không xác minh ngày này.', 'Accepting the entry does not verify the date.')}
            </small>
          </p>
        </fieldset>
      )}
      {generation && (
        <details>
          <summary>{L('Nguồn đề xuất LLM và bản gốc', 'Model source and original text')}</summary>
          <p>
            <small>
              {generation.provider} · {L('model yêu cầu', 'requested model')} {generation.requestedModel} ·{' '}
              {L('model trả về', 'answering model')} {generation.actualModel || L('không rõ', 'unknown')} ·{' '}
              {when(generation.generatedAt)}
            </small>
          </p>
          <pre>{generation.originalText}</pre>
          <p>{entry.metadata.rationale}</p>
          {entry.metadata.uncertainties?.map((u, i) => (
            <p key={i}>{u}</p>
          ))}
        </details>
      )}
      {entry.evidence.map(e => (
        <Evidence key={e.change.id} evidence={e} />
      ))}
      <div className="row">
        {editable && (
          <>
            <button className="go" onClick={() => void patch('accepted')}>
              {L('Chấp nhận Entry', 'Accept entry')}
            </button>
            <button onClick={() => void patch('proposed')}>{L('Lưu chỉnh sửa Entry', 'Save edits')}</button>
            <button onClick={() => void patch('rejected')}>{L('Từ chối Entry', 'Reject entry')}</button>
            <button disabled={!selected} onClick={() => void attach()}>
              {L('Gắn Change đã chọn', 'Attach selected changes')}
            </button>
          </>
        )}
        {entry.status === 'accepted' && (
          <button
            onClick={() => {
              if (
                window.confirm(
                  L(
                    'Mở lại Entry để chỉnh sửa? Entry sẽ cần được duyệt lại.',
                    'Reopen this entry for editing? It will need to be accepted again.',
                  ),
                )
              )
                void update({ reopen: true });
            }}
          >
            {L('Mở lại để sửa Entry', 'Reopen to edit')}
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            void copyText(entryMarkdown(entry, lang)).then(
              () => setCopied(['Đã sao chép bản đã lưu của Entry.', 'The saved entry was copied.']),
              e => setCopied(toMessage(e)),
            )
          }
        >
          {L('Sao chép Markdown', 'Copy as Markdown')}
        </button>
        {copied && <small role="status">{say(copied)}</small>}
      </div>
    </article>
  );
}
export default function ChangelogPanel({
  visible,
  workspaceId,
  documents,
  recorded,
}: {
  visible: boolean;
  workspaceId: string;
  documents: WorkspaceDocument[];
  recorded: RecordedChange | null;
}) {
  const { L, say, when, n, adv } = useUi();
  const [changes, setChanges] = useState<RecordedChange[]>([]),
    [entries, setEntries] = useState<ChangelogEntry[]>([]),
    [selected, setSelected] = useState<string[]>([]);
  const [document, setDocument] = useState(''),
    [status, setStatus] = useState(''),
    [text, setText] = useState('');
  const [error, setError] = useState<Message>(''),
    [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<AIIntegrationState>({ providers: {} }),
    [provider, setProvider] = useState(''),
    [model, setModel] = useState(''),
    [instruction, setInstruction] = useState('');
  const generation = useRef(0);
  const query = `?workspaceId=${encodeURIComponent(workspaceId)}`;
  async function load() {
    const [c, e] = await Promise.all([
      api<RecordedChange[]>('/changes' + query),
      api<ChangelogEntry[]>('/changelog/entries' + query),
    ]);
    setChanges(c);
    setEntries(e);
  }
  useEffect(() => {
    if (workspaceId) void load().catch(e => setError(toMessage(e)));
  }, [workspaceId, recorded]);
  useEffect(() => {
    if (recorded?.workspaceId === workspaceId) setSelected([recorded.id]);
  }, [recorded]);
  useEffect(() => {
    if (visible) request<AIIntegrationState>('/api/ai/state').then(setProviders, e => setError(toMessage(e)));
  }, [visible]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  function invalidate() {
    generation.current++;
    setBusy(false);
  }
  async function perform(action: () => Promise<unknown>, proposal = false) {
    const token = ++generation.current;
    setBusy(true);
    setError('');
    try {
      await action();
      if (token === generation.current) {
        await load();
        if (!proposal) setText('');
      }
    } catch (e) {
      if (token === generation.current) setError(toMessage(e));
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  const match = (c: RecordedChange) => !document || [c.left.documentId, c.right.documentId].includes(document);
  if (!workspaceId)
    return <p className="box pad">{L('Chọn thư mục ở tab Soạn trước.', 'Choose a folder in the Write tab first.')}</p>;
  return (
    <section id="changelog-panel" aria-label="Changelog" className="stack">
      <div className="box pad">
        <h2>
          {L('Change đã ghi', 'Recorded changes')} ({n(changes.length)})
        </h2>
        {!changes.length ? (
          <p>
            {L(
              'Chưa có gì. Vào tab So sánh, so hai bản rồi bấm Ghi Change.',
              'Nothing yet. In the Compare tab, compare two versions and press Record change.',
            )}
          </p>
        ) : (
          <p>
            <small>
              {L(
                'Chọn nhiều Change để viết một Entry cho nhiều tài liệu.',
                'Pick several changes to write one entry for several documents.',
              )}
            </small>
          </p>
        )}
        <div className="picks">
          {changes.filter(match).map(c => (
            <label key={c.id}>
              <input
                type="checkbox"
                aria-label={`${L('Chọn Change', 'Pick change')} ${c.id}`}
                checked={selected.includes(c.id)}
                onChange={e => {
                  invalidate();
                  setSelected(previous =>
                    e.target.checked ? [...previous, c.id] : previous.filter(id => id !== c.id),
                  );
                }}
              />
              <span>{label(c, when)}</span>
            </label>
          ))}
        </div>
        <textarea
          aria-label={L('Entry thủ công', 'Entry written by hand')}
          className="short"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={L('Điều gì đã đổi, và ảnh hưởng tới quy tắc nào', 'What changed, and which rule it affects')}
        />
        <div className="row">
          <button
            className="go"
            disabled={busy || !selected.length || !text.trim()}
            onClick={() => void perform(() => api('/changelog/entries', { workspaceId, text, changeIds: selected }))}
          >
            {L('Tạo Entry thủ công', 'Create entry')}
          </button>
        </div>
        <details>
          <summary>{L('Đề xuất changelog bằng LLM', 'Have a model propose an entry')}</summary>
          <p>
            {L(
              'Đề xuất không bao giờ tự được duyệt. Không có key vẫn dùng đủ cách viết tay.',
              'A proposal is never accepted by itself. Without a key, writing by hand still works in full.',
            )}
          </p>
          <div className="row">
            <label>
              Provider
              <select
                aria-label={L('Provider changelog', 'Changelog provider')}
                value={provider}
                onChange={e => {
                  invalidate();
                  setProvider(e.target.value);
                  setModel(providers.providers[e.target.value]?.defaultModel || '');
                }}
              >
                <option value="">{L('Chọn provider', 'Choose a provider')}</option>
                {Object.entries(providers.providers)
                  .filter(([, p]) => p.enabled)
                  .map(([id, p]) => (
                    <option key={id} value={id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            {(adv || !providers.providers[provider]?.defaultModel) && (
              <label>
                Model
                <input
                  aria-label={L('Model changelog', 'Changelog model')}
                  value={model}
                  onChange={e => {
                    invalidate();
                    setModel(e.target.value);
                  }}
                />
              </label>
            )}
            <label>
              {L('Yêu cầu thêm', 'Extra request')}
              <input
                aria-label={L('Yêu cầu changelog', 'Changelog request')}
                maxLength={4000}
                value={instruction}
                onChange={e => {
                  invalidate();
                  setInstruction(e.target.value);
                }}
              />
            </label>
            <button
              disabled={busy || !selected.length || !provider || !model}
              onClick={() =>
                void perform(
                  () =>
                    api('/changelog/propose', {
                      workspaceId,
                      changeIds: [...selected],
                      provider,
                      model,
                      userRequest: instruction,
                    }),
                  true,
                )
              }
            >
              {L('Tạo đề xuất Entry', 'Propose an entry')}
            </button>
          </div>
        </details>
        {error && (
          <p role="alert" className="note bad">
            {say(error)}
          </p>
        )}
      </div>
      <div className="head bare">
        <h2>
          {L('Các Entry', 'Entries')} ({n(entries.length)})
        </h2>
        <label>
          {L('Tài liệu', 'Document')}
          <select
            aria-label={L('Lọc tài liệu changelog', 'Filter by document')}
            value={document}
            onChange={e => setDocument(e.target.value)}
          >
            <option value="">{L('Tất cả tài liệu', 'All documents')}</option>
            {documents.map(d => (
              <option key={d.id} value={d.id}>
                {d.relativePath}
              </option>
            ))}
          </select>
        </label>
        <label>
          {L('Trạng thái', 'Status')}
          <select
            aria-label={L('Lọc trạng thái changelog', 'Filter by status')}
            value={status}
            onChange={e => setStatus(e.target.value)}
          >
            <option value="">{L('Tất cả trạng thái', 'All statuses')}</option>
            {Object.entries(statusLabels).map(([value, name]) => (
              <option key={value} value={value}>
                {say(name)}
              </option>
            ))}
          </select>
        </label>
        <button disabled={busy} onClick={() => void perform(load)}>
          {L('Tải lại changelog', 'Reload')}
        </button>
      </div>
      <fieldset disabled={busy} className="stack">
        {entries
          .filter(e => (!status || e.status === status) && e.evidence.some(ev => match(ev.change)))
          .map(e => (
            <Entry
              key={e.id}
              entry={e}
              selected={selected.length}
              update={body =>
                perform(() => api(`/changelog/entries/${e.id}`, { ...(body as object), workspaceId }, 'PATCH'))
              }
              attach={() =>
                perform(() => api(`/changelog/entries/${e.id}/evidence`, { workspaceId, changeIds: selected }))
              }
            />
          ))}
      </fieldset>
    </section>
  );
}
