import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useModuleRuntime } from './ModuleRuntime';
import type { StudioNode } from '../sessions/studio-session';
import type { OpenDocument, DocumentDiff } from '../workspace-types';
import type { InstructionVersion } from '../version-types';
import { api } from '../api';
import { AREAS } from '../settings';
import { KINDS } from '../document-kind';
import { emptySource } from '../graph';
import VersionPanel from './VersionPanel';
import { PhysicalDiff } from './PhysicalDiff';
import type { TextSelection } from '../operation-types';

export default function VersionModule({ node }: { node: StudioNode }) {
  const r = useModuleRuntime(),
    { root } = r,
    { studioModel: studio, L } = root,
    incoming = r.input(node.id, 'source'),
    p = node.data.params;
  const wired = studio.edges.some(e => e.target === node.id && e.targetHandle === 'source');
  const inputReady = !wired || (incoming?.type === 'source' && !!incoming.side.documentId);
  const documentId = incoming?.type === 'source' ? incoming.side.documentId : wired ? '' : p.documentId || '';
  const doc = root.everything.find(d => d.id === documentId),
    workspaceId = doc?.workspaceId || p.workspaceId || root.active;
  const documents = useMemo(
    () => root.everything.filter(d => d.workspaceId === workspaceId),
    [root.everything, workspaceId],
  );
  const [opened, setOpened] = useState<OpenDocument | null>(null),
    [history, setHistory] = useState(false),
    [oldId, setOldId] = useState(''),
    [newId, setNewId] = useState('');
  const [diff, setDiff] = useState<DocumentDiff | null>(null),
    [snapshot, setSnapshot] = useState<{ id: string; content: string } | null>(null),
    [error, setError] = useState('');
  const [selectedVersion, setSelectedVersion] = useState<InstructionVersion | null>(null);
  const [passage, setPassage] = useState<TextSelection | null>(null);
  const key = r.signature(node.id),
    area = p.area || doc?.kind || root.area;
  const context = JSON.stringify([workspaceId, area, documentId, oldId, newId, history, p.versionId, inputReady]);
  const scope = useRef({ key: context, epoch: 0 }),
    mounted = useRef(true);
  if (scope.current.key !== context) scope.current = { key: context, epoch: scope.current.epoch + 1 };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    setOpened(null);
    setDiff(null);
    setSnapshot(null);
    if (documentId)
      void api<OpenDocument>(`/documents/${documentId}`).then(
        data => {
          if (active) {
            setOpened(data);
            setOldId(data.revisions.at(-2)?.id || data.revisions[0]?.id || '');
            setNewId(data.revisions.at(-1)?.id || '');
          }
        },
        e => {
          if (active) setError(e.message);
        },
      );
    return () => {
      active = false;
    };
  }, [documentId, doc?.currentHash]);
  useEffect(() => {
    setDiff(null);
    setSnapshot(null);
    setPassage(null);
    setError('');
  }, [workspaceId, area]);
  useEffect(() => {
    if (!p.area) studio.patch(node.id, { area });
  }, [area]);
  useEffect(() => {
    r.publish(node.id, key, { selection: passage ? { type: 'selection', selection: passage } : undefined });
  }, [key, passage]);
  useEffect(() => {
    setPassage(null);
  }, [snapshot?.id, documentId]);
  const act = async (action: (isCurrent: () => boolean) => Promise<void>) => {
    const epoch = scope.current.epoch,
      isCurrent = () => mounted.current && scope.current.epoch === epoch;
    setError('');
    try {
      await action(isCurrent);
    } catch (e) {
      if (isCurrent()) setError((e as Error).message);
    }
  };
  const revisions = opened?.revisions.map((rev, i) => (
    <option key={rev.id} value={rev.id}>
      {i + 1} · {root.when(rev.observedAt)}
    </option>
  ));
  return (
    <div className="studio-tool-content stack">
      <label>
        {L('Workspace module', 'Module workspace')}
        <select
          aria-label={L('Workspace module', 'Module workspace')}
          disabled={wired}
          value={workspaceId}
          onChange={e => {
            if (e.target.value !== workspaceId)
              studio.patch(node.id, {
                workspaceId: e.target.value,
                documentId: '',
                versionId: '',
                source: emptySource(),
              });
          }}
        >
          {root.workspaces.map(w => (
            <option key={w.id} value={w.id}>
              {w.rootPath}
            </option>
          ))}
        </select>
      </label>
      <label>
        {L('Tài liệu module', 'Module document')}
        <select
          aria-label={L('Tài liệu module', 'Module document')}
          disabled={wired}
          value={documentId}
          onChange={e => studio.patch(node.id, { documentId: e.target.value })}
        >
          <option value="">—</option>
          {documents.map(d => (
            <option key={d.id} value={d.id}>
              {d.relativePath}
            </option>
          ))}
        </select>
      </label>
      <label>
        {L('Khu module', 'Module area')}
        <select
          aria-label={L('Khu module', 'Module area')}
          value={area}
          onChange={e => {
            if (e.target.value !== area)
              studio.patch(node.id, { area: e.target.value as typeof area, versionId: '', source: emptySource() });
          }}
        >
          {KINDS.map(k => (
            <option key={k} value={k}>
              {root.say(AREAS[k].name)}
            </option>
          ))}
        </select>
      </label>
      <div className="seg" role="group" aria-label={L('Loại phiên bản', 'Kind of versions')}>
        <button aria-pressed={!history} onClick={() => setHistory(false)}>
          {L('Cây phiên bản', 'Version tree')}
        </button>
        <button aria-pressed={history} onClick={() => setHistory(true)}>
          {L('Lịch sử lưu của file', 'Save history of a file')}
        </button>
      </div>
      {!inputReady && (
        <p role="alert">
          {incoming
            ? L(
                'Phiên bản cần nguồn file hoặc revision có định danh tài liệu. Văn bản live/văn bản dán không có lịch sử file. Hãy nối cổng File trên đĩa hoặc nguồn revision, hoặc ngắt dây để chọn tài liệu tại module. Dây và pin đã lưu vẫn được giữ; đầu ra đang bị chặn.',
                'The Versions module requires a file or revision reference. Live or pasted text has no file history. Connect the File on disk port or a revision source, or disconnect to choose a local document. Saved wires and pins are kept; outputs are blocked.',
              )
            : L(
                'Nguồn đang nối chưa sẵn sàng. Phiên bản cần nguồn file hoặc revision có định danh tài liệu; đầu ra đang bị chặn, dây và pin đã lưu vẫn được giữ.',
                'The connected source is not ready. Versions requires a file or revision reference; outputs are blocked while saved wires and pins are kept.',
              )}
        </p>
      )}
      <div hidden={history || !inputReady}>
        <VersionPanel
          key={`${workspaceId}:${area}`}
          visible={node.data.visible && !history && inputReady}
          workspaceId={workspaceId}
          documents={documents}
          opened={documentId}
          kind={area}
          initialChosen={p.versionId}
          onSelected={version => {
            setSelectedVersion(version);
            if (inputReady && version && (version.id !== p.versionId || !p.source?.revisionId))
              studio.patch(node.id, {
                versionId: version.id,
                source: { ...emptySource(), documentId: version.documentId, revisionId: version.revisionId },
              });
          }}
        />
      </div>
      {inputReady &&
        p.source?.revisionId &&
        (r.output(node.id, 'source') ? (
          <small>
            {L('Revision đầu ra', 'Output revision')}: {p.source.revisionId}
          </small>
        ) : (
          <p role="alert">
            {L(
              'Revision đã lưu thuộc workspace khác. Chọn lại phiên bản trong workspace của module; tham chiếu cũ vẫn được giữ.',
              'The saved revision belongs to another workspace. Select a version in this module’s workspace; the old reference is kept.',
            )}
          </p>
        ))}
      {error && <p role="alert">{root.say(error)}</p>}
      {history &&
        inputReady &&
        (opened ? (
          <section aria-label={L('Lịch sử revision', 'Revision history')} className="stack">
            <h2>{opened.document.relativePath}</h2>
            <p>
              {opened.revisions.length} {L('bản đã lưu', 'saved revisions')}
            </p>
            <label>
              {L('Bản cũ', 'Old')}
              <select
                aria-label={L('Revision cũ', 'Old revision')}
                value={oldId}
                onChange={e => {
                  setOldId(e.target.value);
                  setDiff(null);
                }}
              >
                {revisions}
              </select>
            </label>
            <label>
              {L('Bản mới', 'New')}
              <select
                aria-label={L('Revision mới', 'New revision')}
                value={newId}
                onChange={e => {
                  setNewId(e.target.value);
                  setDiff(null);
                }}
              >
                {revisions}
              </select>
            </label>
            <div className="row">
              <button
                disabled={!oldId || !newId}
                onClick={() =>
                  void act(async isCurrent => {
                    const data = await api<DocumentDiff>(`/diff?old=${oldId}&new=${newId}`);
                    if (isCurrent()) setDiff(data);
                  })
                }
              >
                {L('So sánh', 'Compare')}
              </button>
              <button
                disabled={!oldId}
                onClick={() =>
                  void act(async isCurrent => {
                    const data = await api<{ content: string }>(`/revisions/${oldId}`);
                    if (isCurrent()) {
                      setSnapshot({ id: oldId, content: data.content });
                      studio.patch(node.id, { source: { ...emptySource(), documentId, revisionId: oldId } });
                    }
                  })
                }
              >
                {L('Đọc snapshot cũ', 'Read the old revision')}
              </button>
            </div>
            {diff && <PhysicalDiff diff={diff} />}
            {snapshot && (
              <div>
                <details open>
                  <summary>{L('Nội dung bản cũ', 'Text of the old revision')}</summary>
                  <pre data-testid="snapshot-content">{snapshot.content}</pre>
                </details>
                {root.adv && (
                  <details>
                    <summary>{L('Chọn đoạn trong snapshot', 'Select a passage in this revision')}</summary>
                    <textarea
                      aria-label={L('Nội dung snapshot', 'Revision text')}
                      readOnly
                      value={snapshot.content.replace(/\r\n/g, '\n')}
                      onSelect={e => {
                        const el = e.currentTarget,
                          range = { start: el.selectionStart, end: el.selectionEnd };
                        setPassage(
                          range.end > range.start
                            ? {
                                documentId,
                                source: { kind: 'revision', revisionId: snapshot.id },
                                contentHash: opened.revisions.find(rev => rev.id === snapshot.id)!.contentHash,
                                range,
                                selectedText: el.value.slice(range.start, range.end),
                              }
                            : null,
                        );
                      }}
                    />
                    <button
                      disabled={!passage}
                      onClick={() => studio.attach(node.id, 'selection', 'audit', 'selection')}
                    >
                      {L('Đưa sang Kiểm tra', 'Take to Audit')}
                    </button>
                  </details>
                )}
              </div>
            )}
          </section>
        ) : (
          <p>
            {L(
              'Chọn tài liệu hoặc nối nguồn để xem revision.',
              'Choose a document or connect a source to inspect revisions.',
            )}
          </p>
        ))}
    </div>
  );
}
