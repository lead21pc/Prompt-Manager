import { useEffect, useMemo, useRef } from 'react';
import { api } from '../api';
import { splitParts } from '../sections';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { AuditFinding, OperationRequest, OperationResponse, TextSelection } from '../operation-types';
import { useSessionState } from './session-state';
/** of: the conditions the part was checked under, so a result is never counted under other ones. */
type Outcome = { findings?: AuditFinding[]; error?: Message; of: string };
export type AuditChecks = {
  name: string;
  key: string;
  checks: { ask: string; look: string; must: string[]; never: string[] }[];
};
export function useSectionAuditSession({
  material,
  workspaceId,
  provider,
  model,
  userRequest,
  checks,
}: {
  material: TextSelection | null;
  workspaceId: string;
  provider: string;
  model: string;
  userRequest: string;
  checks?: AuditChecks;
}) {
  const { L, say, n } = useUi(),
    parts = useMemo(() => (material ? splitParts(material.selectedText) : []), [material]);
  const sessionKey = material
    ? JSON.stringify([
        workspaceId,
        material.documentId,
        material.source.kind,
        material.source.kind === 'revision' ? material.source.revisionId : '',
        material.contentHash,
        material.range,
      ])
    : '';
  const usePairState = <T>(initial: T | (() => T)) => useSessionState<T>(sessionKey, initial);
  const generation = useRef(0);
  const [done, setDone] = usePairState<Record<number, Outcome>>({}),
    [at, setAt] = usePairState(-1),
    stop = useRef(false);
  const of = JSON.stringify([provider, model, userRequest, checks?.key || '']),
    now = useRef(of);
  now.current = of;
  useEffect(
    () => () => {
      generation.current++;
      stop.current = true;
    },
    [sessionKey],
  );
  const current = (i: number) => (done[i]?.of === of ? done[i] : undefined),
    earlier = (i: number) => (done[i] && done[i].of !== of ? done[i] : undefined);
  const name = (i: number) =>
    parts[i].titles.length
      ? `${parts[i].titles[0]}${parts[i].titles.length > 1 ? ` … ${parts[i].titles.at(-1)}` : ''}`
      : `${L('từ dòng', 'from line')} ${parts[i].line}`;
  async function run() {
    if (!material || at >= 0) return;
    const token = ++generation.current;
    stop.current = false;
    const asked = of;
    for (let i = 0; i < parts.length && !stop.current && token === generation.current; i++) {
      // A change of model, request or checks while it runs ends the run: what is still coming back belongs to the old conditions.
      if (now.current !== asked) break;
      if (done[i]?.findings && done[i].of === asked) continue;
      setAt(i);
      const { start, end } = parts[i],
        from = material.range.start;
      const outline = L(
        `Đây là phần ${i + 1}/${parts.length} của một văn bản dài. Chỉ nêu vấn đề nằm trong phần này. Các phần: ${parts.map((_, j) => name(j)).join(' | ')}`,
        `This is part ${i + 1} of ${parts.length} of a long text. Report only problems inside this part. The parts: ${parts.map((_, j) => name(j)).join(' | ')}`,
      );
      const request: OperationRequest = {
        contractVersion: 'm2-v1',
        workspaceId,
        operation: 'audit',
        provider,
        model,
        fullDocument: false,
        userRequest: [userRequest, outline].filter(Boolean).join('\n\n').slice(0, 4000),
        selections: [
          {
            ...material,
            range: { start: from + start, end: from + end },
            selectedText: material.selectedText.slice(start, end),
          },
        ],
        ...(checks ? { checks: checks.checks } : {}),
      };
      let outcome: Outcome;
      try {
        const response = await api<OperationResponse>('/llm-operation', request);
        outcome =
          response.result?.operation === 'audit'
            ? { findings: response.result.findings, of: asked }
            : {
                error: response.execution.error || [
                  'Phần này không có kết quả dùng được.',
                  'This part gave no usable result.',
                ],
                of: asked,
              };
      } catch (e) {
        outcome = { error: toMessage(e), of: asked };
      }
      setDone(previous => ({ ...previous, [i]: outcome }));
    }
    if (token === generation.current) setAt(-1);
  }
  const now_ = parts.map((_, i) => current(i)),
    finished = now_.filter(o => o?.findings).length,
    found = now_.reduce((sum, o) => sum + (o?.findings?.length || 0), 0),
    failed = now_.some(o => o?.error);
  const stale = parts.filter((_, i) => earlier(i)).length;
  return {
    L,
    say,
    n,
    parts,
    at,
    current,
    earlier,
    name,
    run,
    finished,
    found,
    failed,
    stale,
    stopAfterPart: () => {
      stop.current = true;
    },
  };
}
