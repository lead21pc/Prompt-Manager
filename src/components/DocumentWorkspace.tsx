import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import OperationPanel from './OperationPanel';
import ChangelogPanel from './ChangelogPanel';
import ComparisonPanel, { tick } from './ComparisonPanel';
import FileTree from './FileTree';
import Home from './Home';
import RecoveryPanel from './RecoveryPanel';
import ExportPanel from './ExportPanel';
import PluginFrame from './PluginFrame';
import { usePlugins } from '../plugin-host';
import { live } from '../plugin-types';
import SidePane from './PromptTools';
import VersionPanel from './VersionPanel';
import { PhysicalDiff } from './PhysicalDiff';
import StudioCanvas from './StudioCanvas';
import { ExpandButton, usePopout } from './popout';
import { api } from '../api';
import { AREAS, UiError, setSettings } from '../settings';
import { keep } from '../storage';
import { KINDS } from '../document-kind';
import type { Tab } from '../settings';
import { structureSummary } from '../verification';
import type { TextSelection } from '../operation-types';
import type { WorkspaceDocument, SearchHit, DocumentDiff } from '../workspace-types';

const normalized = (text: string) => text.replace(/\r\n/g, '\n');
const CARET = 'pm-caret';
const NONE: WorkspaceDocument[] = [];
export default function DocumentWorkspace({ tab }: { tab: Tab }) {
  const {
    L, say, when, n, adv, files, lang,
    area, split, recorded, workspaces, active, root, setRoot,
    loaded, shown, documents, everything, filter, setFilter, comparison,
    setComparison, opened, setOpened, draft, query, setQuery, hits,
    setHits, searched, setSearched, error, warnings, setWarnings, notice,
    setNotice, busy, oldId, setOldId, newId, setNewId, diff,
    setDiff, snapshot, setSnapshot, pendingSelection, setPendingSelection, capture: captureSelection, unsaved,
    recovery, setRecovery, exporting, setExporting, history, setHistory, fileName,
    setFileName, flush, forget, navigation, dirty, external, perform,
    read, scan, readAll, patchDocument, show, hide, folder,
    resumable, goLine, openDocument, load, changeContent, pickArea, createFile,
    selectWorkspace, registerWorkspace, saveFile, restoreDraft, rememberPosition, positionFor
  } = useWorkspaceSession();
  const [big, setBig] = useState(false), list = usePopout<HTMLElement>(big, () => setBig(false));
  const editor = useRef<HTMLTextAreaElement>(null), panels = usePlugins().plugins.filter(p => live(p, 'panel'));
  const capture = (area: HTMLTextAreaElement, source: TextSelection['source'], hash: string) => captureSelection({ start: area.selectionStart, end: area.selectionEnd }, area.value, source, hash);
  function revealLine(documentId: string, line: number, text: string, focus = true) {
    requestAnimationFrame(() => {
      const area = editor.current;
      if (!area || !area.offsetWidth || area.dataset.document !== documentId) return;
      const lines = normalized(text).split('\n');
      const offset = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0);
      if (focus) { area.focus(); area.setSelectionRange(offset, offset + (lines[line - 1]?.length || 0)); } else area.setSelectionRange(offset, offset);
      // Long lines wrap, so the line number does not give the height: measure the text above in a copy with the same wrapping.
      const copy = area.cloneNode() as HTMLTextAreaElement;
      copy.style.cssText = 'position:absolute;visibility:hidden;height:0;min-height:0'; copy.removeAttribute('aria-label'); copy.style.width = `${area.offsetWidth}px`;
      copy.value = area.value.slice(0, offset); area.after(copy);
      area.scrollTop = copy.scrollHeight - area.clientHeight / 2; copy.remove();
    });
  }
  useEffect(() => { if (navigation && navigation.documentId === opened?.document.id) revealLine(navigation.documentId, navigation.line, navigation.text, navigation.focus); }, [navigation, opened?.document.id]);
  useLayoutEffect(() => {
    const area = editor.current, position = opened && positionFor(opened.document.id);
    if (area && position) { area.setSelectionRange(position.start, position.end); area.scrollTop = position.top; }
  }, [opened?.document.id]);
  const remember = (area: HTMLTextAreaElement) => { if (opened) rememberPosition(opened.document.id, { start: area.selectionStart, end: area.selectionEnd, top: area.scrollTop }); };
  const off = (...tabs: Tab[]) => !tabs.includes(tab);
  const here = documents.filter(d => !d.kind || d.kind === area), elsewhere = documents.filter(d => !here.includes(d));
  const named = (list: WorkspaceDocument[]) => list.filter(d => d.relativePath.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  const showFiles = tab === 'edit' ? files || !opened : tab !== 'ver' || history, empty = <p className="box pad">{!active ? L('Chọn thư mục chứa file .txt, .md, .mdc, .yaml hoặc .yml. Không cần API key.', 'Choose a folder with .txt, .md, .mdc, .yaml or .yml files. No API key is needed.') : here.length ? L('Chọn một file trong danh sách để bắt đầu.', 'Choose a file from the list to start.')
    : L('Khu này chưa có file. Tạo file mới, hoặc mở một file ở “Khu khác” rồi đổi khu cho nó.', 'This area has no files yet. Create one, or open a file under “Other areas” and move it here.')}</p>;
  const revisionOptions = opened?.revisions.map((r, i) => <option key={r.id} value={r.id}>{i + 1} · {when(r.observedAt)}{adv ? ` · ${r.id.slice(0, 8)}` : ''}</option>);
  const choose = window.promptManagerDesktop && <button type="button" disabled={busy} onClick={() => void perform(async () => {
    const selected = await window.promptManagerDesktop!.chooseWorkspace(); if (selected) await registerWorkspace(selected);
  })}>{L('Mở workspace…', 'Open folder…')}</button>;
  const addForm = <form onSubmit={e => { e.preventDefault(); void perform(() => registerWorkspace(root)); }}>
    <input aria-label={L('Đường dẫn workspace', 'Folder path')} placeholder={L('Dán đường dẫn thư mục', 'Paste a folder path')} value={root} onChange={e => setRoot(e.target.value)} />
    <button disabled={busy || !root.trim()}>{L('Đăng ký thư mục', 'Add folder')}</button>
  </form>;
  const nameFilter = <input aria-label={L('Lọc tên/đường dẫn', 'Filter name or path')} placeholder={L('Lọc theo tên', 'Filter by name')} value={filter} onChange={e => { setFilter(e.target.value); setSearched(false); }} />;
  const rescan = (ids: string[]) => void perform(async () => { await readAll(ids); setNotice(['Đã quét lại file trên đĩa.', 'Files on disk were scanned again.']); });
  const folders = <>
        <label><span>{L('Thư mục', 'Folder')}</span><select aria-label={L('Workspace đã đăng ký', 'Registered folder')} title={workspaces.find(w => w.id === active)?.rootPath} value={active} disabled={busy} onChange={e => void selectWorkspace(e.target.value)}>
          <option value="" disabled>{L('Chọn thư mục', 'Choose a folder')}</option>
          {workspaces.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}
        </select></label>
        <div className="row">
          {choose}
          <button disabled={busy || !active} onClick={() => rescan([active])}>{L('Quét lại', 'Rescan')}</button>
        </div>
        <details key={active ? 'more' : 'first'} open={!active}><summary>{L('Thêm thư mục', 'Add a folder')}</summary>{addForm}</details>
        {!!active && <form className="inline" onSubmit={e => { e.preventDefault(); void perform(createFile); }}>
          <input aria-label={L('Tên file mới', 'New file name')} placeholder={area === 'agents' ? 'AGENTS.md' : L('Tên file mới', 'New file name')} value={fileName} onChange={e => setFileName(e.target.value)} />
          <button disabled={busy || !fileName.trim()}>{L('Tạo file', 'Create file')}</button>
        </form>}</>;
  const unopened = workspaces.filter(w => !shown.includes(w.id));
  /** Compare: every open folder in one list. Opening or closing one leaves the two sides and the result alone. */
  const compareFiles = <>
    <div className="line-up">{nameFilter}
      <button className="icon" disabled={busy || !shown.length} aria-label={L('Quét lại', 'Rescan')} title={L('Quét lại', 'Rescan')} onClick={() => rescan([...new Set([...shown, ...everything.filter(d => comparison.candidates.includes(d.id)).map(d => d.workspaceId)])])}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6" /></svg></button>
      <ExpandButton open={big} name={L('danh sách file', 'the file list')} toggle={() => setBig(!big)} /></div>
    {!!unopened.length && <select aria-label={L('Workspace đã đăng ký', 'Registered folder')} value="" disabled={busy} onChange={e => { const id = e.target.value; void perform(async () => { const data = await read(id, false); setWarnings(data.errors); show(id); }); }}>
      <option value="">{L('Mở lại thư mục', 'Reopen a folder')} ({n(unopened.length)})</option>
      {unopened.map(w => <option key={w.id} value={w.id}>{w.rootPath}</option>)}</select>}
    <details key={shown.join()}><summary>{L('Thêm thư mục', 'Add a folder')}</summary>{choose}{addForm}</details>
    <fieldset disabled={busy}>{shown.map(id => { const name = folder(id), docs = named(loaded[id] || NONE); return <details key={id} open className="folder" role="group" aria-label={name}>
      <summary title={workspaces.find(w => w.id === id)?.rootPath}><span>{name}</span> <small>{n(docs.length)} {L('file', docs.length === 1 ? 'file' : 'files')}</small>
        <button type="button" aria-label={`${L('Đóng thư mục', 'Close folder')} ${name}`} title={L('Đóng thư mục. File trên đĩa và cặp đang so không đổi.', 'Close the folder. Files on disk and the current pair stay as they are.')} onClick={e => { e.preventDefault(); hide(id); }}>×</button></summary>
      <FileTree documents={docs} open={() => {}} candidates={comparison.candidates} toggle={id => setComparison(previous => tick(previous, id))} sides={{ A: comparison.left.documentId, B: comparison.right.documentId }} /></details>; })}</fieldset></>;
  return <div id="document-workspace" hidden={off('home', 'edit', 'diff', 'audit', 'log', 'ver')}>
    {error && <div role="alert" className="note bad">{say(error)}</div>}
    {notice && <div role="status" className="note">{say(notice)}</div>}
    {!!warnings.length && <div role="alert" className="note">{warnings.map(say).join('\n')}</div>}
    {tab === 'home' && <Home documents={documents} unsaved={unsaved} pick={pickArea} open={id => { setSettings({ tab: 'edit' }); void openDocument(id); }}
      resume={[...new Set([...documents.filter(d => unsaved.has(d.id)), ...resumable(documents)])].slice(0, 6)}>
      <p>{L('File mới thuộc khu đang chọn', 'A new file belongs to the chosen area')}: <strong>{say(AREAS[area].name)}</strong></p>{folders}</Home>}
    <div style={{ '--top': split ? `${split}px` : 'clamp(190px, 37%, 420px)' } as React.CSSProperties} className={tab === 'diff' ? 'work pair' : showFiles && !off('edit', 'ver') ? 'work' : 'work alone'}>
      <aside ref={list} hidden={!showFiles || off('edit', 'diff', 'ver')} className="box files" aria-label={L('Danh sách file', 'File list')}>
        {tab === 'diff' ? compareFiles : <>{tab !== 'home' && folders}
        <hr />
        {nameFilter}
        <form className="inline" onSubmit={e => { e.preventDefault(); void perform(async () => {
          const data = await api<{ hits: SearchHit[]; errors: string[] }>(`/workspaces/${active}/search?q=${encodeURIComponent(query)}`);
          setHits(data.hits); setWarnings(data.errors); setSearched(true);
          await scan(active);
        }); }}>
          <input aria-label={L('Tìm nội dung', 'Search text')} value={query} onChange={e => { setQuery(e.target.value); setSearched(false); }} placeholder={L('Tìm trong nội dung', 'Search inside files')} />
          <button disabled={busy || !active}>{L('Tìm', 'Search')}</button>
        </form>
        {searched ? <div className="hits"><p>{n(hits.length)} {L('kết quả', 'results')}</p><button onClick={() => setSearched(false)}>{L('Về danh sách file', 'Back to the file list')}</button>
          {hits.map(hit => <button className="hit" key={`${hit.document.id}:${hit.line}`} disabled={busy}
            onClick={() => void openDocument(hit.document.id, hit.line)}>{hit.document.relativePath}:{hit.line}<small>{hit.preview}</small></button>)}
        </div> : <fieldset disabled={busy}><FileTree documents={named(here)}
          selected={opened?.document.id} open={id => void openDocument(id)} candidates={[]} />
          {!!elsewhere.length && <details key={filter ? 'found' : 'all'} open={!!filter}><summary>{L('Khu khác', 'Other areas')} ({n(named(elsewhere).length)})</summary><FileTree documents={named(elsewhere)} selected={opened?.document.id} open={id => void openDocument(id)} candidates={[]} /></details>}</fieldset>}</>}
      </aside>
      <div hidden={off('edit')} className="write">
        <StudioCanvas controls={opened && <label className="studio-control"><span>{L('Loại tài liệu', 'Document kind')}</span><select aria-label={L('Khu của file', 'Area of this file')} disabled={busy} value={opened.document.kindBasis === 'set' ? opened.document.kind! : ''} onChange={e => void perform(async () => {
          const document = await api<WorkspaceDocument>(`/documents/${opened.document.id}`, { kind: e.target.value || null }, 'PATCH');
          setOpened(previous => previous && { ...previous, document }); patchDocument(document); if (document.kind) setSettings({ area: document.kind });
        })}>
          <option value="">{opened.document.kindBasis === 'set' ? L('Để app tự đoán', 'Let the app guess') : `${opened.document.kind ? say(AREAS[opened.document.kind].name) : L('Chưa rõ khu', 'Area unclear')} (${L('tự đoán', 'guessed')})`}</option>
          {KINDS.map(k => <option key={k} value={k}>{say(AREAS[k].name)}</option>)}</select></label>}>{!opened || !draft ? empty : <div className="stack">
          <div className="head bare">
            <button className="icon" aria-pressed={!files} aria-label={files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')} title={files ? L('Ẩn danh sách file', 'Hide file list') : L('Hiện danh sách file', 'Show file list')} onClick={() => setSettings({ files: !files })}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM10 5v14" /></svg></button>
            <h2>{opened.document.relativePath}</h2>
            <span className={`tag ${dirty ? 'mark' : ''}`}>{dirty ? L('chưa lưu', 'unsaved') : L('đã lưu', 'saved')}</span>
            {adv && <small>UTF-8{opened.bom ? ' BOM' : ''} · {opened.lineEnding}</small>}
            {(adv || dirty || external) && <button disabled={busy} onClick={() => void openDocument(opened.document.id)}>{L('Mở lại file', 'Reopen file')}</button>}
            {dirty && <button disabled={busy} onClick={() => { if (window.confirm(L('Bỏ draft và nạp nội dung hiện tại trên đĩa? Bản nháp này vẫn nằm trong Bản khôi phục thêm 7 ngày.', 'Discard your draft and load the text on disk? The draft stays among the recovery copies for 7 days.'))) {
              const { id } = opened.document; void perform(async () => {
                if (!await flush()) throw new UiError(['Chưa ghi được bản khôi phục nên chưa bỏ bản nháp.', 'The recovery copy could not be written, so the draft was not discarded.']);
                await forget(id); await load(id);
              });
            } }}>{L('Bỏ draft / nạp lại', 'Discard draft')}</button>}
            <button aria-pressed={recovery} onClick={() => { void flush().then(() => setRecovery(!recovery)); }}>{L('Bản khôi phục', 'Recovery copies')}</button>
            {(opened.document.kind || area) !== 'prompt' && <button aria-pressed={exporting} onClick={() => setExporting(!exporting)}>{L('Xuất…', 'Export…')}</button>}
            <button className="go" disabled={busy} onClick={() => void saveFile()}>{L('Lưu file', 'Save file')}</button>
          </div>
          {external && <p className="note">{L('File trên đĩa khác bản đang mở; lưu sẽ kiểm tra xung đột.', 'The file on disk differs from the one you opened; saving will check for a conflict.')}</p>}
          {opened.lineEnding === 'mixed' && <p className="note">{L('Line ending hỗn hợp: có thể đọc, từ chối lưu thay đổi để tránh chuyển đổi âm thầm.', 'Mixed line endings: the file can be read, but changes will not be saved, to avoid a silent conversion.')}</p>}
          {opened.parsed.error && <p role="alert" className="note">{L('YAML không hợp lệ; vẫn sửa và so sánh được.', 'The YAML is not valid; you can still edit and compare.')} {opened.parsed.error}</p>}
          {recovery && <RecoveryPanel documentId={opened.document.id} text={draft.content} disabled={busy} restore={copy => restoreDraft(copy.id)} />}
          {exporting && (opened.document.kind || area) !== 'prompt' && <ExportPanel key={opened.document.id} documentId={opened.document.id} relativePath={opened.document.relativePath} text={normalized(opened.content)} dirty={dirty}
            workspaceRoot={workspaces.find(w => w.id === active)?.rootPath} exported={folder => { if (folder === workspaces.find(w => w.id === active)?.rootPath) void scan(active); }} />}
          <div className="two">
            <div className="box editor">
              <textarea ref={editor} data-document={opened.document.id} onScroll={e => remember(e.currentTarget)} aria-label={L('Nội dung tài liệu', 'Document text')} spellCheck={false} disabled={busy} value={draft.content}
                onSelect={e => { remember(e.currentTarget); keep(CARET, { id: opened.document.id, at: e.currentTarget.selectionStart }); if (!dirty && !external) capture(e.currentTarget, { kind: 'current', documentId: opened.document.id }, opened.hash); else setPendingSelection(null); }} onChange={e => changeContent(e.target.value)} />
              <div className="foot row"><small>{dirty ? L('Lưu trước rồi mới kiểm tra được một đoạn.', 'Save first to check a passage.') : L('Bôi đen một đoạn để kiểm tra riêng.', 'Select a passage to check it alone.')}</small>
                <button disabled={dirty || !pendingSelection} onClick={() => setSettings({ tab: 'audit' })}>{L('Đưa sang Kiểm tra', 'Take to Audit')}</button></div>
            </div>
            <SidePane key={opened.document.id} documentId={opened.document.id} path={opened.document.relativePath} value={draft.content} goLine={line => goLine(line, draft.content)} />
          </div>
          {panels.map(p => <PluginFrame key={p.manifest.id} plugin={p} point="panel" />)}
          {adv && <p data-testid="structure-check" className="tech">{L('Kiểm tra cấu trúc bản đã lưu:', 'Structure check of the saved file:')} {structureSummary(opened.stats, lang)}</p>}
        </div>}</StudioCanvas>
      </div>
      <div hidden={off('diff')} className="cells"><ComparisonPanel /></div>
      <div hidden={off('ver')} className="stack">
        <div className="seg" role="group" aria-label={L('Loại phiên bản', 'Kind of versions')}><button aria-pressed={!history} onClick={() => setHistory(false)}>{L('Cây phiên bản', 'Version tree')}</button>
          <button aria-pressed={history} onClick={() => setHistory(true)}>{L('Lịch sử lưu của file', 'Save history of a file')}</button></div>
        <div hidden={history}><VersionPanel visible={tab === 'ver' && !history} workspaceId={active} documents={documents} opened={opened?.document.id} /></div>
        {history && (!opened ? empty : <section aria-label={L('Lịch sử revision', 'Revision history')} className="stack">
          <div className="box pad">
            <h2>{opened.document.relativePath}</h2>
            <p>{n(opened.revisions.length)} {L('bản đã lưu', opened.revisions.length === 1 ? 'saved revision' : 'saved revisions')}</p>
            <div className="row">
              <label>{L('Bản cũ', 'Old')}<select aria-label={L('Revision cũ', 'Old revision')} value={oldId} onChange={e => { setOldId(e.target.value); setDiff(null); }}>{revisionOptions}</select></label>
              <label>{L('Bản mới', 'New')}<select aria-label={L('Revision mới', 'New revision')} value={newId} onChange={e => { setNewId(e.target.value); setDiff(null); }}>{revisionOptions}</select></label>
            </div>
            <div className="row">
              <button className="go" disabled={busy || !oldId || !newId} onClick={() => void perform(async () => setDiff(await api<DocumentDiff>(`/diff?old=${oldId}&new=${newId}`)))}>{L('So sánh', 'Compare')}</button>
              <button disabled={busy || !oldId} onClick={() => void perform(async () => {
                const data = await api<{ content: string }>(`/revisions/${oldId}`); setSnapshot({ id: oldId, content: data.content });
              })}>{L('Đọc snapshot cũ', 'Read the old revision')}</button>
            </div>
          </div>
          {diff && <div className="box"><PhysicalDiff diff={diff} /></div>}
          {snapshot && <div className="box"><details open><summary>{L('Nội dung bản cũ', 'Text of the old revision')}{adv ? ` · ${snapshot.id}` : ''}</summary><pre data-testid="snapshot-content">{snapshot.content}</pre></details>
            {adv && <details><summary>{L('Chọn đoạn trong snapshot', 'Select a passage in this revision')}</summary><textarea aria-label={L('Nội dung snapshot', 'Revision text')} readOnly value={normalized(snapshot.content)} onSelect={e => capture(e.currentTarget, { kind: 'revision', revisionId: snapshot.id }, opened.revisions.find(r => r.id === snapshot.id)!.contentHash)} />
              <div className="foot row"><button disabled={pendingSelection?.source.kind !== 'revision'} onClick={() => setSettings({ tab: 'audit' })}>{L('Đưa sang Kiểm tra', 'Take to Audit')}</button></div></details>}</div>}
        </section>)}
      </div>
      <div hidden={off('log')}><ChangelogPanel key={active} visible={tab === 'log'} workspaceId={active} documents={documents} recorded={recorded} /></div>
      <div hidden={off('audit')}><OperationPanel /></div>
    </div>
  </div>;
}
