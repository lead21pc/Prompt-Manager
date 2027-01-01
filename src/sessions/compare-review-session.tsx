import { useCallback, useEffect, useMemo, useRef } from 'react';
import { api } from '../api';
import { differences, PAIRING, unitKey, unseenLines } from '../differences';
import type { Difference, DifferenceKind, MeaningItem } from '../differences';
import { count, rewordingKey, rewordings, sectionOf } from '../compare-summary';
import type { Rewording } from '../compare-summary';
import { deploymentTargets, detectPlatform } from '../instruction-platforms';
import { readSaved } from '../components/AgentBox';
import { useSessionState } from './session-state';
import { slowRegex } from '../check-sets';
import { useRegexWork } from '../regex-work';
import type { Choice, Usage } from '../components/AgentBox';
import { keep, stored } from '../storage';
import { toMessage, useUi } from '../settings';
import type { Message, Pair } from '../settings';
import type { OperationRequest, OperationResponse } from '../operation-types';
import type { DocumentComparison } from '../workspace-types';

export type View = 'over' | 'list' | 'full' | 'behavior' | 'tech';
export const VIEWS: [View, Pair][] = [
  ['over', ['Tổng quan', 'Overview']],
  ['list', ['Khác biệt', 'Differences']],
  ['full', ['Cả bài', 'Whole text']],
  ['behavior', ['Hành vi', 'Behaviour']],
  ['tech', ['Kỹ thuật', 'Technical']],
];
export const PREVIEWS = 3,
  VIEW = 'pm-compare-view',
  PAIRING_KEY = 'pm-pairing',
  TARGET = 'pm-length-target',
  LOG = 'pm-ai-log',
  JOINED = 'pm-joined';
/** What a person decided about possible rewordings of one pair of texts: pairs joined, as [oldUnit, newUnit], and pairs turned down. */
type Decisions = { join: [number, number][]; no: string[] };
const readDecisions = (pair: string): Decisions => {
  const all = stored<any>(JOINED, {}),
    mine = all && typeof all === 'object' ? all[pair] : undefined;
  const join = Array.isArray(mine?.join)
    ? mine.join.filter((p: any) => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger))
    : [];
  return { join, no: Array.isArray(mine?.no) ? mine.no.filter((k: any) => typeof k === 'string') : [] };
};
function keepDecisions(pair: string, value: Decisions) {
  const all = stored<any>(JOINED, {}),
    rest = all && typeof all === 'object' && !Array.isArray(all) ? Object.entries(all).filter(([k]) => k !== pair) : [];
  // The newest hundred pairs of texts; an empty decision takes no room.
  keep(
    JOINED,
    Object.fromEntries([...(value.join.length || value.no.length ? [[pair, value]] : []), ...rest].slice(0, 100)),
  );
}
/** One call to an agent, kept on this computer for the Technical view. Holds no text of the prompts. */
/** What an opinion was given under: the agent, its reasoning level, the extra instruction, and whether it read both versions or only the list. */
export type From = { by: string; effort: string; instruction: string; full: boolean };
/** of names the conditions the opinion holds for; under other conditions it is an earlier answer that counts nowhere. */
type Said = MeaningItem & { from: From; of: string };
type Call = {
  at: string;
  provider: string;
  model: string;
  effort?: string;
  items: number;
  input: number;
  output: number;
  reasoning: number;
  ms: number;
  error?: Message;
};
const readLog = () => {
  const list = stored<any>(LOG, []);
  return (
    Array.isArray(list) ? list.filter(c => c && typeof c.at === 'string' && typeof c.model === 'string') : []
  ) as Call[];
};
const readPairing = () => {
  const v = stored<any>(PAIRING_KEY, PAIRING.default);
  return typeof v === 'number' && v >= PAIRING.min && v <= PAIRING.max ? v : PAIRING.default;
};

/** Few enough per call for a model to answer each one with care, and for the request to stay under the server's limit. */
export function batches(list: Difference[], perCall = 20) {
  const result: Difference[][] = [];
  let size = 0;
  for (const d of list) {
    const length = (d.oldText?.length || 0) + (d.newText?.length || 0);
    if (!result.length || result.at(-1)!.length >= perCall || size + length > 15000) {
      result.push([]);
      size = 0;
    }
    result.at(-1)!.push(d);
    size += length;
  }
  return result;
}
export function useCompareReviewSession({
  result,
  diff,
  workspaceId,
}: {
  result: DocumentComparison | null;
  diff: Omit<NonNullable<OperationRequest['diff']>, 'factIds' | 'pairing'> | null;
  workspaceId: string;
}) {
  const { L, say, n, lang, tab, adv, limits, when, area } = useUi();
  const sessionKey = result
    ? JSON.stringify([result.left, result.right].map(s => [s.kind, s.documentId, s.revisionId, s.contentHash]))
    : '';
  const usePairState = <T,>(initial: T | (() => T)) => useSessionState<T>(sessionKey, initial);
  const [agentSaved, setAgentSaved] = usePairState(readSaved);
  const [a, b] = useMemo(
    () =>
      (['oldText', 'newText'] as const).map(side =>
        (result?.rows || [])
          .map(row => row[side])
          .filter(line => line !== undefined)
          .join('\n'),
      ),
    [result],
  );
  const [pairing, setPairing] = usePairState(readPairing),
    [pattern, setPattern] = usePairState(''),
    [section, setSection] = usePairState<string | null>(null);
  const pairKey = result ? `${result.left.contentHash}:${result.right.contentHash}` : '',
    [decided, setDecided] = usePairState(() => readDecisions(pairKey)),
    [maybeOnly, setMaybeOnly] = usePairState(false);
  const list = useMemo(() => differences(a, b, pairing, decided.join), [a, b, pairing, decided.join]);
  // Lines the line diff saw change that the sentences leave out: shown so the list is never taken for the whole story.
  const unseen = useMemo(() => unseenLines(a, b, list), [a, b, list]),
    quiet = unseen.old.length + unseen.new.length;
  const [view, setViewState] = usePairState<View>(() => {
    const v = stored<View>(VIEW, 'over');
    return VIEWS.some(([id]) => id === v) ? v : 'over';
  });
  // A behaviour test runs an agent on a rule file it reads from a folder, and needs two saved versions to stand as evidence.
  const behaves =
    area === 'agents' && !!result && result.left.kind !== 'text' && result.right.kind !== 'text' && !!workspaceId;
  const shownView: View = (view === 'tech' && !adv) || (view === 'behavior' && !behaves) ? 'over' : view,
    setView = (v: View) => {
      setViewState(v);
      keep(VIEW, v);
    };
  const [only, setOnly] = usePairState<DifferenceKind | ''>(''),
    [focus, setFocus] = usePairState('');
  const [choice, setChoice] = usePairState<Choice | null>(null),
    [estimate, setEstimate] = usePairState<number | undefined>(undefined),
    [used, setUsed] = usePairState<Usage>({ input: 0, output: 0, reasoning: 0, calls: 0 });
  // Kept by sentence, not by number: a new pairing or a join numbers the list anew.
  const [answers, setAnswers] = usePairState<Record<string, Said>>({}),
    [basis, setBasis] = usePairState<Choice | null>(null),
    [log, setLog] = usePairState(readLog);
  const [note2, setNote2] = usePairState(''),
    [busy, setBusy] = usePairState(false),
    [error, setError] = usePairState<Message>(''),
    [note, setNote] = usePairState<Message>(''),
    generation = useRef(0),
    counting = useRef(0);
  const [preview, setPreview] = usePairState<{
      system: string;
      content: string;
      inputTokens: number;
      command?: { line: string; systemFile?: string; env: string[]; stdin: string };
    } | null>(null),
    [previewError, setPreviewError] = usePairState<Message>('');
  const [target, setTarget] = usePairState(() => {
    const saved = stored<string>(TARGET, ''),
      found = detectPlatform(result?.right.relativePath || ''),
      has = (id: string) => deploymentTargets.some(t => t.id === id && t.limit);
    return has(saved)
      ? saved
      : deploymentTargets.find(t => t.limit && found && (t.id === found || t.id.startsWith(`${found}:`)))?.id ||
          'chatgpt:paid';
  });

  // The agent, its level and the extra instruction shape every opinion. With no agent chosen, the last one stands.
  const of = JSON.stringify([basis?.provider || '', basis?.model || '', basis?.effort || '', note2.trim()]),
    now = useRef(of);
  now.current = of;
  const byId = useMemo(
    () =>
      Object.fromEntries(
        list.flatMap(d => (answers[unitKey(d)]?.of === of ? [[d.id, answers[unitKey(d)]]] : [])),
      ) as Record<string, Said>,
    [list, answers, of],
  );
  const earlierOf = (d: Difference) => {
    const a = answers[unitKey(d)];
    return a && a.of !== of ? a : undefined;
  };
  const maybe = useMemo(() => rewordings(list, d => byId[d.id], new Set(decided.no)), [list, byId, decided.no]);
  const maybeOf = useMemo(
    () =>
      new Map<string, Rewording>(
        maybe.flatMap(r => [
          [r.lost.id, r],
          [r.added.id, r],
        ]),
      ),
    [maybe],
  );
  function decide(next: Decisions) {
    setDecided(next);
    keepDecisions(pairKey, next);
  }
  const join = (r: Rewording) => decide({ ...decided, join: [...decided.join, [r.lost.oldUnit!, r.added.newUnit!]] });
  const split = (d: Difference) =>
    decide({ ...decided, join: decided.join.filter(([x, y]) => x !== d.oldUnit || y !== d.newUnit) });
  const reject = (r: Rewording) => decide({ ...decided, no: [...decided.no, rewordingKey(r)] });
  const slow = slowRegex(pattern),
    regex = useMemo(() => {
      if (!pattern.trim()) return null;
      if (slowRegex(pattern)) return undefined;
      try {
        return new RegExp(pattern, 'iu');
      } catch {
        return undefined;
      }
    }, [pattern]);
  const filtered = useRegexWork(
    useMemo(
      () =>
        regex ? { kind: 'filter' as const, pattern, items: list.map(d => [d.oldText || '', d.newText || '']) } : null,
      [regex, list],
    ),
  );
  const matched = regex ? list.filter((_d, i) => filtered.result?.matches?.[i]) : list;
  const inSection = section === null ? matched : matched.filter(d => sectionOf(d) === section),
    counts = count(inSection);
  const kinds = only ? inSection.filter(d => d.kind === only) : inSection,
    shown = maybeOnly ? kinds.filter(d => maybeOf.has(d.id)) : kinds;
  const open = shown.filter(d => !byId[d.id]),
    todo = open.length ? open : shown;
  const groups = batches(todo, choice?.perCall),
    calls = groups.length;
  const request = note2.trim() || L('Viết explanation bằng tiếng Việt.', 'Write every explanation in English.');
  const build = (batch: Difference[]): OperationRequest => ({
    contractVersion: 'm2-v1',
    workspaceId,
    operation: 'meaning',
    selections: [],
    fullDocument: false,
    provider: choice!.provider,
    model: choice!.model,
    ...(choice!.effort ? { effort: choice!.effort } : {}),
    diff: {
      ...diff,
      factIds: batch.map(d => d.id),
      ...(pairing !== PAIRING.default ? { pairing } : {}),
      ...(decided.join.length ? { joined: decided.join } : {}),
    },
    userRequest: request,
  });
  const plan =
    choice && groups.length && !busy
      ? JSON.stringify([choice, groups.map(g => g.map(d => d.id)), request, pairing, decided.join])
      : '';
  useEffect(() => {
    // Counted on the server from the exact request, a moment after the choice settles.
    const token = ++counting.current;
    setEstimate(undefined);
    setPreview(null);
    setPreviewError('');
    if (!plan) return;
    // Each preview recomputes the differences on the server, so the first few batches stand for the rest, at their average.
    const sample = groups.slice(0, PREVIEWS);
    const timer = setTimeout(
      () =>
        void Promise.all(sample.map(g => api<NonNullable<typeof preview>>('/llm-operation/preview', build(g)))).then(
          found => {
            if (token === counting.current) {
              const sum = found.reduce((total, f) => total + f.inputTokens, 0);
              setEstimate(Math.round(sum + (sum / found.length) * (groups.length - found.length)));
              setPreview(found[0]);
            }
          },
          e => {
            if (token === counting.current) setPreviewError(toMessage(e));
          },
        ),
      300,
    );
    return () => clearTimeout(timer);
  }, [plan]);
  useEffect(
    () => () => {
      generation.current++;
      counting.current++;
    },
    [sessionKey],
  );
  // A new pairing or a join numbers the differences anew; the answers stay with their sentences.
  useEffect(() => setFocus(''), [list]);
  const choose = useCallback(
    (next: Choice | null) => {
      if (JSON.stringify(next) === JSON.stringify(choice)) return;
      stop();
      setChoice(next);
      if (next) setBasis(next);
    },
    [choice, setChoice],
  );
  function stop() {
    generation.current++;
    setBusy(false);
  }
  function remember(entry: Call) {
    setLog(previous => {
      const next = [entry, ...previous].slice(0, 50);
      keep(LOG, next);
      return next;
    });
  }
  async function ask() {
    const token = ++generation.current,
      asked = of,
      instruction = note2.trim();
    setBusy(true);
    setError('');
    setNote('');
    try {
      for (const batch of groups) {
        // Another agent, level or instruction while it runs ends the run; what was asked under the old ones is not mixed in.
        if (now.current !== asked) break;
        const started = performance.now(),
          sent = build(batch);
        let response: OperationResponse;
        try {
          response = await api<OperationResponse>('/llm-operation', sent);
        } catch (e) {
          remember({
            at: new Date().toISOString(),
            provider: sent.provider,
            model: sent.model,
            effort: sent.effort,
            items: batch.length,
            input: 0,
            output: 0,
            reasoning: 0,
            ms: Math.round(performance.now() - started),
            error: toMessage(e),
          });
          throw e;
        }
        const { result: found, execution } = response,
          u = execution.usage,
          failed = found?.operation !== 'meaning';
        remember({
          at: new Date().toISOString(),
          provider: execution.actualProvider,
          model: execution.actualModel || execution.requestedModel,
          effort: sent.effort,
          items: batch.length,
          input: u?.input ?? execution.tokensUsed ?? 0,
          output: u?.output || 0,
          reasoning: u?.reasoning || 0,
          ms: execution.latencyMs ?? Math.round(performance.now() - started),
          ...(failed
            ? { error: execution.error || ['AI không trả về kết quả dùng được.', 'The AI gave no usable result.'] }
            : {}),
        });
        if (token !== generation.current || now.current !== asked) return;
        if (u || execution.tokensUsed)
          setUsed(previous => ({
            input: previous.input + (u?.input ?? execution.tokensUsed ?? 0),
            output: previous.output + (u?.output || 0),
            reasoning: previous.reasoning + (u?.reasoning || 0),
            calls: previous.calls + 1,
          }));
        if (failed) {
          setError(execution.error || ['AI không trả về kết quả dùng được.', 'The AI gave no usable result.']);
          return;
        }
        const from: From = {
          by: `${execution.actualProvider}/${execution.actualModel || execution.requestedModel}`,
          effort: sent.effort || '',
          instruction,
          full: !!response.texts,
        };
        setAnswers(previous => ({
          ...previous,
          ...Object.fromEntries(
            found.items.flatMap(item => {
              const d = batch.find(x => x.id === item.id);
              return d ? [[unitKey(d), { ...item, from, of: asked }]] : [];
            }),
          ),
        }));
      }
    } catch (e) {
      if (token === generation.current) setError(toMessage(e));
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  return {
    L,
    say,
    n,
    lang,
    tab,
    adv,
    limits,
    when,
    area,
    agentSaved,
    setAgentSaved,
    a,
    b,
    pairing,
    setPairing,
    pattern,
    setPattern,
    section,
    setSection,
    decided,
    maybeOnly,
    setMaybeOnly,
    list,
    unseen,
    quiet,
    behaves,
    shownView,
    setView,
    only,
    setOnly,
    focus,
    setFocus,
    choice,
    setChoice,
    estimate,
    used,
    answers,
    log,
    setLog,
    note2,
    setNote2,
    busy,
    error,
    note,
    setNote,
    preview,
    previewError,
    target,
    setTarget,
    of,
    byId,
    earlierOf,
    maybe,
    maybeOf,
    decide,
    join,
    split,
    reject,
    slow,
    regex,
    filtered,
    matched,
    counts,
    shown,
    open,
    todo,
    calls,
    choose,
    stop,
    ask,
  };
}
