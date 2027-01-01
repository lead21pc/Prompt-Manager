import React, { useState } from 'react';
import { useWorkspaceSession } from '../sessions/WorkspaceSession';
import { tick } from '../sessions/comparison-selection';
import FileTree from './FileTree';
import { ExpandButton, usePopout } from './popout';

/** A picker belongs to its Compare instance, including candidates and filtering. */
export default function ComparisonSources() {
  const s = useWorkspaceSession(),
    { L, say } = s;
  const [filter, setFilter] = useState(''),
    [root, setRoot] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [big, setBig] = useState(false);
  const element = usePopout<HTMLElement>(big, () => setBig(false)),
    unopened = s.workspaces.filter(w => !s.shown.includes(w.id));
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside
      ref={element}
      className="comparison-sources"
      aria-label={L('Tài liệu của module So sánh', 'Compare module documents')}
    >
      <div className="line-up">
        <input
          aria-label={L('Lọc tên/đường dẫn', 'Filter name or path')}
          value={filter}
          placeholder={L('Lọc theo tên', 'Filter by name')}
          onChange={e => setFilter(e.target.value)}
        />
        <button aria-label={L('Quét lại', 'Rescan')} disabled={busy} onClick={() => void act(() => s.readAll(s.shown))}>
          ↻
        </button>
        <ExpandButton open={big} name={L('danh sách file', 'the file list')} toggle={() => setBig(!big)} />
      </div>
      {!!unopened.length && (
        <select
          aria-label={L('Workspace đã đăng ký', 'Registered folder')}
          value=""
          onChange={e =>
            void act(async () => {
              const id = e.target.value;
              await s.readAll([id]);
              s.show(id);
            })
          }
        >
          <option value="">{L('Mở lại thư mục', 'Reopen a folder')}</option>
          {unopened.map(w => (
            <option key={w.id} value={w.id}>
              {w.rootPath}
            </option>
          ))}
        </select>
      )}
      <details>
        <summary>{L('Thêm thư mục', 'Add a folder')}</summary>
        {window.promptManagerDesktop && (
          <button
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const selected = await window.promptManagerDesktop!.chooseWorkspace();
                if (selected) await s.registerWorkspace(selected, false);
              })
            }
          >
            {L('Mở workspace…', 'Open folder…')}
          </button>
        )}
        <form
          onSubmit={e => {
            e.preventDefault();
            void act(async () => {
              await s.registerWorkspace(root, false);
              setRoot('');
            });
          }}
        >
          <input
            aria-label={L('Đường dẫn workspace', 'Folder path')}
            value={root}
            onChange={e => setRoot(e.target.value)}
          />
          <button disabled={!root.trim() || busy}>{L('Đăng ký thư mục', 'Add folder')}</button>
        </form>
      </details>
      {error && <p role="alert">{say(error)}</p>}
      <fieldset disabled={busy}>
        {s.shown.map(id => {
          const docs = (s.loaded[id] || []).filter(d =>
              d.relativePath.toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
            ),
            name = s.folder(id);
          return (
            <details key={id} open className="folder" role="group" aria-label={name}>
              <summary title={s.workspaces.find(w => w.id === id)?.rootPath}>
                <span>{name}</span>
                <small>{docs.length} file</small>
                <button
                  type="button"
                  aria-label={`${L('Đóng thư mục', 'Close folder')} ${name}`}
                  onClick={e => {
                    e.preventDefault();
                    s.hide(id);
                  }}
                >
                  ×
                </button>
              </summary>
              <FileTree
                documents={docs}
                open={() => {}}
                candidates={s.comparison.candidates}
                toggle={id => s.setComparison(previous => tick(previous, id))}
                sides={{ A: s.comparison.left.documentId, B: s.comparison.right.documentId }}
              />
            </details>
          );
        })}
      </fieldset>
    </aside>
  );
}
