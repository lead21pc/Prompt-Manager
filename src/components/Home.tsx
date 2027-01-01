import React from 'react';
import { AREAS, useUi } from '../settings';
import { KINDS } from '../document-kind';
import type { DocumentKind } from '../document-kind';
import type { WorkspaceDocument } from '../workspace-types';

const ICONS: Record<DocumentKind, React.ReactNode> = {
  ci: (
    <>
      <path d="M5 4h14v11H11l-4 4v-4H5z" />
      <path d="M9 8h6M9 11h4" />
    </>
  ),
  prompt: (
    <>
      <path d="M4 5h16v14H4z" />
      <path d="M8 9l3 3-3 3M13 15h4" />
    </>
  ),
  agents: (
    <>
      <path d="M6 3h8l4 4v14H6zM14 3v4h4" />
      <path d="M11 11l-2 2.5 2 2.5M13.5 11l2 2.5-2 2.5" />
    </>
  ),
};
/** The front page: pick an area, or go on with a file. */
export default function Home({
  documents,
  resume,
  unsaved,
  pick,
  open,
  children,
}: {
  documents: WorkspaceDocument[];
  resume: WorkspaceDocument[];
  unsaved: Set<string>;
  pick: (area: DocumentKind) => void;
  open: (id: string) => void;
  children: React.ReactNode;
}) {
  const { L, say, n, area } = useUi();
  return (
    <div className="stack" data-testid="home">
      <div className="dial" role="group" aria-label={L('Chọn khu', 'Choose an area')}>
        {KINDS.map(kind => {
          const count = documents.filter(d => !d.missing && d.kind === kind).length;
          return (
            <button key={kind} data-area={kind} aria-pressed={area === kind} onClick={() => pick(kind)}>
              <span className="bubble">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {ICONS[kind]}
                </svg>
              </span>
              <strong>{say(AREAS[kind].name)}</strong>
              <span>{say(AREAS[kind].caption)}</span>
              <small>
                {count ? `${n(count)} ${L('file', count === 1 ? 'file' : 'files')}` : L('chưa có file', 'no files yet')}
              </small>
            </button>
          );
        })}
      </div>
      <div className="two even">
        <section className="box pad" aria-label={L('Làm tiếp', 'Continue')}>
          <h2>{L('Làm tiếp', 'Continue')}</h2>
          {!resume.length && (
            <p>
              {L('File bạn mở và bản nháp chưa lưu sẽ hiện ở đây.', 'Files you open and unsaved drafts show up here.')}
            </p>
          )}
          <ul className="resume">
            {resume.map(doc => (
              <li key={doc.id}>
                <button onClick={() => open(doc.id)}>
                  <span>{doc.relativePath}</span>
                  {unsaved.has(doc.id) && <span className="tag mark">{L('chưa lưu', 'unsaved')}</span>}
                  <small>{doc.kind ? say(AREAS[doc.kind].name) : L('chưa xếp khu', 'not sorted')}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section className="box pad" aria-label={L('Bắt đầu', 'Start')}>
          <h2>{L('Bắt đầu', 'Start')}</h2>
          {children}
        </section>
      </div>
    </div>
  );
}
