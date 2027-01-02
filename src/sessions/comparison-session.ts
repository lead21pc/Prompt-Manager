import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { api } from '../api';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import { keep, stored } from '../storage';
import { setPluginContext } from '../plugin-host';
import { SIDES, complete } from './comparison-selection';
import type { ComparisonSelection, ComparisonSide, SideName } from './comparison-selection';
import type { RecordedChange } from '../changelog-types';
import type { OperationRequest } from '../operation-types';
import type { ComparisonSource, DocumentComparison, Revision, WorkspaceDocument } from '../workspace-types';
/** Pairs of files compared lately, newest first, so one click brings a pair back. */
type PairSide = { workspaceId: string; documentId: string; revisionId: string; path: string };
export type RecentPair = { left: PairSide; right: PairSide };
const PAIRS = 'pm-pairs';
export const PICKER = 'pm-picker';
const isSide = (v: any) =>
  !!v && ['workspaceId', 'documentId', 'revisionId', 'path'].every(key => typeof v[key] === 'string');
const recentPairs = () => {
  const list = stored<any>(PAIRS, []);
  return (Array.isArray(list) ? list.filter(p => p && isSide(p.left) && isSide(p.right)) : []) as RecentPair[];
};
export const pairKey = (p: RecentPair) => [p.left, p.right].map(s => `${s.documentId}/${s.revisionId}`).join(' ');

export function useComparisonSession({
  selection,
  setSelection,
  documents,
  load,
  onLoaded,
  onFact,
  onRecorded,
  publishContext = true,
}: {
  publishContext?: boolean;
  onRecorded: (change: RecordedChange) => void;
  selection: ComparisonSelection;
  setSelection: React.Dispatch<React.SetStateAction<ComparisonSelection>>;
  documents: WorkspaceDocument[];
  load: (workspaceIds: string[]) => Promise<WorkspaceDocument[]>;
  onLoaded: (result: DocumentComparison) => void;
  onFact: (diff?: OperationRequest['diff']) => void;
}) {
  const { L, say, when, n, adv } = useUi();
  const [recorded, setRecorded] = useState('');
  const [histories, setHistories] = useState<Record<string, Revision[]>>({});
  const [result, setResult] = useState<DocumentComparison | null>(null);
  useEffect(() => {
    if (publishContext) setPluginContext({ comparison: result || undefined });
  }, [result, publishContext]);
  const [error, setError] = useState<Message>('');
  const [stale, setStale] = useState(false);
  const [comparing, setComparing] = useState(false);
  // picking: the file picker stays open over a result. The choice is kept: who picks often keeps it open.
  const [picking, setPicking] = useState(() => stored<string>(PICKER, '') === 'open'),
    [pairs, setPairs] = useState(recentPairs);
  const generation = useRef(0),
    opening = useRef(0);
  const file = (side: SideName) => documents.find(d => d.id === selection[side].documentId);
  // Only a change to one of the two files matters here; opening another folder must not disturb a comparison.
  const state = SIDES.map(side => {
    const doc = file(side);
    return doc ? `${doc.currentHash} ${doc.missing} ${doc.relativePath}` : '';
  }).join('|');
  useEffect(() => {
    onFact(undefined);
    generation.current++;
    opening.current++;
    setResult(null);
    setError('');
    setStale(false);
    setComparing(false);
    setRecorded('');
  }, [selection.left, selection.right]);
  useEffect(() => {
    generation.current++;
    setComparing(false);
  }, [state]);
  useEffect(() => {
    if (
      result &&
      [result.left, result.right].some(source => {
        if (source.kind !== 'current') return false;
        const doc = documents.find(d => d.id === source.documentId);
        return (
          !doc || !!doc.missing || doc.currentHash !== source.contentHash || doc.relativePath !== source.relativePath
        );
      })
    ) {
      setStale(true);
      setResult(null);
      onFact(undefined);
    }
  }, [state, result]);
  useEffect(() => {
    let cancelled = false;
    const ids = [...new Set([selection.left.documentId, selection.right.documentId].filter(Boolean))];
    void Promise.all(ids.map(async id => [id, await api<Revision[]>(`/documents/${id}/revisions`)] as const))
      .then(entries => {
        if (!cancelled) setHistories(Object.fromEntries(entries));
      })
      .catch(e => {
        if (!cancelled) setError(toMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [selection.left.documentId, selection.right.documentId, state]);
  // After the effects above, which clear the previous result.
  useEffect(() => {
    if (selection.run) void compare();
  }, [selection.run]);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  function changeSide(side: SideName, value: ComparisonSide) {
    generation.current++;
    setSelection(previous => ({
      ...previous,
      [side]: value,
      candidates:
        value.documentId && !previous.candidates.includes(value.documentId)
          ? [...previous.candidates, value.documentId]
          : previous.candidates,
    }));
  }
  async function compare() {
    onFact(undefined);
    const token = ++generation.current;
    setComparing(true);
    setError('');
    setResult(null);
    setStale(false);
    setRecorded('');
    const source = (side: ComparisonSide): ComparisonSource =>
      !side.documentId
        ? { kind: 'text', text: side.text }
        : side.revisionId
          ? { kind: 'revision', revisionId: side.revisionId }
          : { kind: 'current', documentId: side.documentId };
    try {
      const data = await api<DocumentComparison>('/diff', {
        left: source(selection.left),
        right: source(selection.right),
      });
      if (token !== generation.current) return;
      onLoaded(data);
      setResult(data);
      const side = (s: DocumentComparison['left']): PairSide => ({
        workspaceId: documents.find(d => d.id === s.documentId)?.workspaceId || '',
        documentId: s.documentId,
        revisionId: s.revisionId || '',
        path: s.relativePath,
      });
      const pair = { left: side(data.left), right: side(data.right) };
      if (pair.left.workspaceId && pair.right.workspaceId) {
        const next = [pair, ...recentPairs().filter(p => pairKey(p) !== pairKey(pair))].slice(0, 8);
        keep(PAIRS, next);
        setPairs(next);
      }
    } catch (e) {
      if (token === generation.current) setError(toMessage(e));
    } finally {
      if (token === generation.current) setComparing(false);
    }
  }
  async function openPair(pair: RecentPair) {
    const token = ++opening.current;
    setError('');
    try {
      const known = await load([...new Set([pair.left.workspaceId, pair.right.workspaceId])]);
      // A folder can take a while; a choice made meanwhile wins.
      if (token !== opening.current) return;
      const lost = [pair.left, pair.right].find(s => !known.some(d => d.id === s.documentId));
      if (lost) {
        setError([`Không còn thấy ${lost.path}.`, `${lost.path} is no longer there.`]);
        return;
      }
      setSelection(previous =>
        complete({
          ...previous,
          candidates: [...new Set([pair.left.documentId, pair.right.documentId])],
          left: { ...previous.left, documentId: pair.left.documentId, revisionId: pair.left.revisionId },
          right: { ...previous.right, documentId: pair.right.documentId, revisionId: pair.right.revisionId },
        }),
      );
    } catch (e) {
      if (token === opening.current) setError(toMessage(e));
    }
  }
  const filled = (side: ComparisonSide) => !!side.documentId || !!side.text.trim(),
    ready = filled(selection.left) && filled(selection.right);
  const pasted = !!result && [result.left, result.right].some(s => s.kind === 'text');
  const source = (s: DocumentComparison['left']): ComparisonSource =>
    s.kind === 'text'
      ? { kind: 'text', text: selection[s === result?.left ? 'left' : 'right'].text }
      : s.kind === 'current'
        ? { kind: 'current', documentId: s.documentId }
        : { kind: 'revision', revisionId: s.revisionId! };
  const owner = (documentId: string) => documents.find(d => d.id === documentId)?.workspaceId || '';
  const record = (data: DocumentComparison) => {
    const token = generation.current;
    setComparing(true);
    setError('');
    void api<RecordedChange>('/changes', {
      workspaceId: owner(data.right.documentId),
      left: source(data.left),
      right: source(data.right),
      leftHash: data.left.contentHash,
      rightHash: data.right.contentHash,
    })
      .then(change => {
        if (token === generation.current) {
          onRecorded(change);
          setRecorded(change.workspaceId);
        }
      })
      .catch(e => {
        if (token === generation.current) setError(toMessage(e));
      })
      .finally(() => {
        if (token === generation.current) setComparing(false);
      });
  };
  return {
    L,
    say,
    when,
    n,
    adv,
    recorded,
    histories,
    result,
    error,
    stale,
    comparing,
    picking,
    setPicking,
    pairs,
    generation,
    file,
    changeSide,
    compare,
    openPair,
    ready,
    pasted,
    source,
    owner,
    record,
  };
}
