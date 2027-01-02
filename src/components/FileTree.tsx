import React from 'react';
import { useUi } from '../settings';
import type { WorkspaceDocument } from '../workspace-types';

/** Marks a dragged file, so that ordinary text dragged onto a side is not taken for one. */
export const FILE_DRAG = 'application/x-pm-file';
/** Rows open a file; with a toggle they pick files for a comparison instead, by ticking or by dragging. */
export default function FileTree({
  documents,
  selected,
  open,
  candidates,
  toggle,
  sides,
  prefix = '',
}: {
  documents: WorkspaceDocument[];
  selected?: string;
  open: (id: string) => void;
  prefix?: string;
  candidates: string[];
  toggle?: (id: string) => void;
  sides?: { A: string; B: string };
}) {
  const { L } = useUi();
  const groups = new Map<string, WorkspaceDocument[]>();
  for (const doc of documents) {
    const rest = doc.relativePath.replace(/\\/g, '/').slice(prefix.length);
    // A deleted file and a new folder may share a name; the slash keeps them apart.
    const name = rest.includes('/') ? `${rest.split('/')[0]}/` : rest;
    groups.set(name, [...(groups.get(name) || []), doc]);
  }
  return (
    <ul className="tree">
      {[...groups].map(([name, docs]) => {
        const doc = docs[0];
        if (name.endsWith('/'))
          return (
            <li key={name}>
              <details open>
                <summary>{name}</summary>
                <FileTree
                  documents={docs}
                  prefix={prefix + name}
                  selected={selected}
                  open={open}
                  candidates={candidates}
                  toggle={toggle}
                  sides={sides}
                />
              </details>
            </li>
          );
        const label = (
          <>
            <span>{name}</span> <small>{doc.missing ? L('(đã xóa)', '(deleted)') : doc.type}</small>
            {doc.structure?.error && (
              <small className="warn">{L('Lỗi parse/encoding', 'Parse or encoding error')}</small>
            )}
          </>
        );
        return (
          <li key={name}>
            {toggle ? (
              <label
                title={doc.relativePath}
                className={doc.missing ? 'gone' : ''}
                draggable={!doc.missing}
                onDragStart={e => {
                  e.dataTransfer.setData(FILE_DRAG, doc.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
              >
                <input
                  type="checkbox"
                  aria-label={`${L('Chọn so sánh', 'Compare')} ${doc.relativePath}`}
                  aria-description={
                    [
                      doc.missing && L('đã xóa', 'deleted'),
                      ...(['A', 'B'] as const)
                        .filter(side => sides?.[side] === doc.id)
                        .map(side => `${L('bên', 'side')} ${side}`),
                    ]
                      .filter(Boolean)
                      .join(', ') || undefined
                  }
                  checked={candidates.includes(doc.id)}
                  onChange={() => toggle(doc.id)}
                />
                <span>{label}</span>
                {(['A', 'B'] as const)
                  .filter(side => sides?.[side] === doc.id)
                  .map(side => (
                    <b key={side}>{side}</b>
                  ))}
              </label>
            ) : (
              <button
                disabled={!!doc.missing}
                draggable={!doc.missing}
                onDragStart={e => {
                  e.dataTransfer.setData(FILE_DRAG, doc.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                title={doc.relativePath}
                className={doc.missing ? 'gone' : ''}
                aria-current={selected === doc.id ? 'true' : undefined}
                onClick={() => open(doc.id)}
              >
                {label}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
