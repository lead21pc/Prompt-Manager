import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { usePlugins } from '../plugin-host';
import { live } from '../plugin-types';
import { keep } from '../storage';
import { UiError, setSettings } from '../settings';
import { structureSummary } from '../verification';
import type { TextSelection } from '../operation-types';
import RecoveryPanel from './RecoveryPanel';
import { PhysicalDiff } from './PhysicalDiff';
import ExportPanel from './ExportPanel';
import PluginFrame from './PluginFrame';
import SidePane from './PromptTools';
import { api } from '../api';
import { AREAS } from '../settings';
import { KINDS } from '../document-kind';
import type { DocumentComparison, WorkspaceDocument } from '../workspace-types';
const CARET = 'pm-caret',
  normalized = (text: string) => text.replace(/\r\n/g, '\n');
export default function DocumentEditor() {
  const {
    L,
    say,
    lang,
    adv,
    files,
    opened,
    setOpened,
    patchDocument,
    draft,
    dirty,
    external,
    busy,
    openDocument,
    perform,
    flush,
    forget,
    load,
    recovery,
    setRecovery,
    exporting,
    setExporting,
    saveFile,
    restoreDraft,
    workspaces,
    active,
    scan,
    area,
    capture: captureSelection,
    pendingSelection,
    setPendingSelection,
    navigation,
    rememberPosition,
    positionFor,
    goLine,
    changeContent,
    sendToAudit,
    workbench,
    toAdvanced,
  } = useWorkspaceSession();
  const editor = useRef<HTMLTextAreaElement>(null),
    panels = usePlugins().plugins.filter(p => live(p, 'panel'));
  const [changes, setChanges] = useState(false),
    [changesDiff, setChangesDiff] = useState<DocumentComparison | null>(null);
  useEffect(() => setChanges(false), [opened?.document.id]);
  const showChanges = changes && dirty && !!opened && !!draft;
  // What the draft changes in the file as it was opened, worked out again a moment after typing stops.
  useEffect(() => {
    setChangesDiff(null);
    if (!showChanges) return;
    let live = true;
    const timer = setTimeout(
      () =>
        api<DocumentComparison>('/diff', {
          left: { kind: 'text', text: opened!.content },
          right: { kind: 'text', text: draft!.content },
        }).then(
          d => {
            if (live) setChangesDiff(d);
          },
          () => undefined,
        ),
      300,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [showChanges, opened?.content, draft?.content]);
  const empty = (
    <p className="pad">
      {L('Chọn tài liệu hoặc nối nguồn vào module Soạn.', 'Choose a document or connect a source to the Write module.')}
    </p>
  );
  const capture = (area: HTMLTextAreaElement, source: TextSelection['source'], hash: string) =>
    captureSelection({ start: area.selectionStart, end: area.selectionEnd }, area.value, source, hash);
  function revealLine(documentId: string, line: number, text: string, focus = true) {
    requestAnimationFrame(() => {
      const area = editor.current;
      if (!area || !area.offsetWidth || area.dataset.document !== documentId) return;
      const lines = normalized(text).split('\n');
      const offset = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0);
      if (focus) {
        area.focus();
        area.setSelectionRange(offset, offset + (lines[line - 1]?.length || 0));
      } else area.setSelectionRange(offset, offset);
      // Long lines wrap, so the line number does not give the height: measure the text above in a copy with the same wrapping.
      const copy = area.cloneNode() as HTMLTextAreaElement;
      copy.style.cssText = 'position:absolute;visibility:hidden;height:0;min-height:0';
      copy.removeAttribute('aria-label');
      copy.style.width = `${area.offsetWidth}px`;
      copy.value = area.value.slice(0, offset);
      area.after(copy);
      area.scrollTop = copy.scrollHeight - area.clientHeight / 2;
      copy.remove();
    });
  }
  useEffect(() => {
    if (navigation && navigation.documentId === opened?.document.id)
      revealLine(navigation.documentId, navigation.line, navigation.text, navigation.focus);
  }, [navigation, opened?.document.id]);
  useLayoutEffect(() => {
    const area = editor.current,
      position = opened && positionFor(opened.document.id);
    if (area && position) {
      area.setSelectionRange(position.start, position.end);
      area.scrollTop = position.top;
    }
  }, [opened?.document.id]);
  const remember = (area: HTMLTextAreaElement) => {
    if (opened)
      rememberPosition(opened.document.id, { start: area.selectionStart, end: area.selectionEnd, top: area.scrollTop });
  };
  return (
    <>
      {opened && (
        <label>
          {L('Khu của file', 'Area of this file')}
          <select
            aria-label={L('Khu của file', 'Area of this file')}
            disabled={busy}
            value={opened.document.kindBasis === 'set' ? opened.document.kind! : ''}
            onChange={e =>
              void perform(async () => {
                const document = await api<WorkspaceDocument>(
                  `/documents/${opened.document.id}`,
                  { kind: e.target.value || null },
                  'PATCH',
                );
                setOpened(previous => previous && { ...previous, document });
                patchDocument(document);
                if (document.kind) setSettings({ area: document.kind });
              })
            }
          >
            <option value="">{L('Để app tự đoán', 'Let the app guess')}</option>
            {KINDS.map(k => (
              <option key={k} value={k}>
                {say(AREAS[k].name)}
              </option>
            ))}
          </select>
        </label>
      )}
      {!opened || !draft ? (
        empty
      ) : (
        <div
          className="stack"
          onKeyDown={e => {
            if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
              e.preventDefault();
              e.stopPropagation();
              if (!busy) void saveFile();
            }
          }}
        >
          <div className="head bare">
            {workbench === 'simple' && (
              <button onClick={() => toAdvanced('document')}>{L('Mở trong Advanced', 'Open in Advanced')}</button>
            )}
            <button
              className="icon"
              aria-pressed={!files}
              aria-label={files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')}
              title={files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')}
              onClick={() => setSettings({ files: !files })}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 5h16v14H4zM10 5v14" />
              </svg>
            </button>
            <h2>{opened.document.relativePath}</h2>
            <span className={`tag ${dirty ? 'mark' : ''}`}>
              {dirty ? L('chưa lưu', 'unsaved') : L('đã lưu', 'saved')}
            </span>
            {adv && (
              <small>
                UTF-8{opened.bom ? ' BOM' : ''} · {opened.lineEnding}
              </small>
            )}
            {(adv || dirty || external) && (
              <button disabled={busy} onClick={() => void openDocument(opened.document.id)}>
                {L('Mở lại file', 'Reopen file')}
              </button>
            )}
            {dirty && (
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      L(
                        'Bỏ draft và nạp nội dung hiện tại trên đĩa? Bản nháp này vẫn nằm trong Bản khôi phục thêm 7 ngày.',
                        'Discard your draft and load the text on disk? The draft stays among the recovery copies for 7 days.',
                      ),
                    )
                  ) {
                    const { id } = opened.document;
                    void perform(async () => {
                      if (!(await flush()))
                        throw new UiError([
                          'Chưa ghi được bản khôi phục nên chưa bỏ bản nháp.',
                          'The recovery copy could not be written, so the draft was not discarded.',
                        ]);
                      await forget(id);
                      await load(id);
                    });
                  }
                }}
              >
                {L('Bỏ draft / nạp lại', 'Discard draft')}
              </button>
            )}
            <button
              aria-pressed={recovery}
              onClick={() => {
                void flush().then(() => setRecovery(!recovery));
              }}
            >
              {L('Bản khôi phục', 'Recovery copies')}
            </button>
            {(opened.document.kind || area) !== 'prompt' && (
              <button aria-pressed={exporting} onClick={() => setExporting(!exporting)}>
                {L('Xuất…', 'Export…')}
              </button>
            )}
            <button
              className="go"
              disabled={busy}
              title={L('Lưu file (Ctrl+S)', 'Save file (Ctrl+S)')}
              onClick={() => void saveFile()}
            >
              {L('Lưu file', 'Save file')}
            </button>
          </div>
          {external && (
            <p className="note">
              {L(
                'File trên đĩa khác bản đang mở; lưu sẽ kiểm tra xung đột.',
                'The file on disk differs from the one you opened; saving will check for a conflict.',
              )}
            </p>
          )}
          {opened.lineEnding === 'mixed' && (
            <p className="note">
              {L(
                'Line ending hỗn hợp: có thể đọc, từ chối lưu thay đổi để tránh chuyển đổi âm thầm.',
                'Mixed line endings: the file can be read, but changes will not be saved, to avoid a silent conversion.',
              )}
            </p>
          )}
          {opened.parsed.error && (
            <p role="alert" className="note">
              {L(
                'YAML không hợp lệ; vẫn sửa và so sánh được.',
                'The YAML is not valid; you can still edit and compare.',
              )}{' '}
              {opened.parsed.error}
            </p>
          )}
          {recovery && (
            <RecoveryPanel
              documentId={opened.document.id}
              text={draft.content}
              disabled={busy}
              restore={copy => restoreDraft(copy.id)}
            />
          )}
          {exporting && (opened.document.kind || area) !== 'prompt' && (
            <ExportPanel
              key={opened.document.id}
              documentId={opened.document.id}
              relativePath={opened.document.relativePath}
              text={normalized(opened.content)}
              dirty={dirty}
              workspaceRoot={workspaces.find(w => w.id === active)?.rootPath}
              exported={folder => {
                if (folder === workspaces.find(w => w.id === active)?.rootPath) void scan(active);
              }}
            />
          )}
          <div className="two">
            <div className="box editor">
              <textarea
                ref={editor}
                data-document={opened.document.id}
                onScroll={e => remember(e.currentTarget)}
                aria-label={L('Nội dung tài liệu', 'Document text')}
                spellCheck={false}
                disabled={busy}
                value={draft.content}
                onSelect={e => {
                  remember(e.currentTarget);
                  keep(CARET, { id: opened.document.id, at: e.currentTarget.selectionStart });
                  if (!dirty && !external)
                    capture(e.currentTarget, { kind: 'current', documentId: opened.document.id }, opened.hash);
                  else setPendingSelection(null);
                }}
                onChange={e => changeContent(e.target.value)}
              />
              <div className="foot row">
                <small>
                  {dirty
                    ? L('Lưu trước rồi mới kiểm tra được một đoạn.', 'Save first to check a passage.')
                    : L('Bôi đen một đoạn để kiểm tra riêng.', 'Select a passage to check it alone.')}
                </small>
                {dirty && (
                  <button aria-pressed={showChanges} onClick={() => setChanges(!changes)}>
                    {L('Thay đổi chưa lưu', 'Unsaved changes')}
                  </button>
                )}
                <button
                  disabled={dirty || !pendingSelection}
                  onClick={() => (sendToAudit ? sendToAudit() : setSettings({ tab: 'audit' }))}
                >
                  {L('Đưa sang Kiểm tra', 'Take to Audit')}
                </button>
              </div>
            </div>
            <SidePane
              key={opened.document.id}
              documentId={opened.document.id}
              path={opened.document.relativePath}
              value={draft.content}
              goLine={line => goLine(line, draft.content)}
            />
          </div>
          {showChanges && (
            <section className="box" aria-label={L('Thay đổi chưa lưu', 'Unsaved changes')}>
              <div className="bar">
                <strong>{L('Thay đổi chưa lưu', 'Unsaved changes')}</strong>
                <small>
                  {external
                    ? L(
                        'So với file lúc bạn mở nó. File trên đĩa đã đổi từ đó; lưu sẽ kiểm tra xung đột.',
                        'Against the file as you opened it. The file on disk has changed since; saving will check for a conflict.',
                      )
                    : L(
                        'So với file trên đĩa. Chưa có gì được ghi ra file.',
                        'Against the file on disk. Nothing has been written to the file yet.',
                      )}
                </small>
              </div>
              {changesDiff && (
                <PhysicalDiff
                  diff={changesDiff}
                  heads={[<p key="a">{L('File đã mở', 'File as opened')}</p>, <p key="b">{L('Bản nháp', 'Draft')}</p>]}
                />
              )}
            </section>
          )}
          {panels.map(p => (
            <PluginFrame key={p.manifest.id} plugin={p} point="panel" />
          ))}
          {adv && (
            <p data-testid="structure-check" className="tech">
              {L('Kiểm tra cấu trúc bản đã lưu:', 'Structure check of the saved file:')}{' '}
              {structureSummary(opened.stats, lang)}
            </p>
          )}
        </div>
      )}
    </>
  );
}
