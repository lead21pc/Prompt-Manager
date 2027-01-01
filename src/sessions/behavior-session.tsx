import { useEffect, useMemo, useRef } from 'react';
import { api } from '../api';
import { behaviorMatches, isTestFile, parseTests, tally, TEST_LIMITS, TESTS_TEMPLATE } from '../agent-tests';
import { useRegexWork } from '../regex-work';
import type { BehaviorCall, BehaviorRun, Side, TestSet } from '../agent-tests';
import { readSaved } from '../components/AgentBox';
import { useSessionState } from './session-state';
import type { Choice } from '../components/AgentBox';
import { keep, stored } from '../storage';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { ChangelogEntry } from '../changelog-types';
import type { ComparisonSource, OpenDocument, Workspace, WorkspaceDocument } from '../workspace-types';

const SET = 'pm-behavior-set',
  SAMPLE = 'pm-behavior-sample',
  ATTEMPTS = 'pm-behavior-attempts',
  NO_FOLDER = '-';
/** Every attempt of every case, A and B side by side, so that a slow agent or a stop leaves both versions equally far along. */
const order = (run: BehaviorRun) =>
  Array.from({ length: run.attempts }, (_, i) =>
    run.tests.flatMap((_t, test) => (['a', 'b'] as Side[]).map(side => ({ test, side, attempt: i + 1 }))),
  ).flat();
const answered = (run: BehaviorRun, c: { test: number; side: Side; attempt: number }) =>
  run.calls.some(x => x.test === c.test && x.side === c.side && x.attempt === c.attempt && !x.error);

export function useBehaviorSession({
  left,
  right,
  leftHash,
  rightHash,
  workspaceId,
  documents,
  created,
  active,
}: {
  active?: boolean;
  left: ComparisonSource | undefined;
  right: ComparisonSource | undefined;
  leftHash: string;
  rightHash: string;
  workspaceId: string;
  documents: WorkspaceDocument[];
  created: (workspaceId: string, id: string) => Promise<void>;
}) {
  const { L, say, n, lang, tab, when } = useUi();
  const sessionKey = `${workspaceId}:${leftHash}:${rightHash}`;
  const usePairState = <T,>(initial: T | (() => T)) => useSessionState<T>(sessionKey, initial);
  const [agentSaved, setAgentSaved] = usePairState(readSaved);
  const files = documents.filter(d => d.workspaceId === workspaceId && !d.missing && isTestFile(d.relativePath));
  const [setId, setSetId] = usePairState(() => stored<string>(SET, '')),
    [set, setSet] = usePairState<(TestSet & { path: string }) | null>(null);
  const file = files.find(d => d.id === setId) || (files.length === 1 ? files[0] : undefined);
  const [folders, setFolders] = usePairState<Workspace[]>([]),
    [sample, setSample] = usePairState(() => stored<string>(SAMPLE, ''));
  const [attempts, setAttempts] = usePairState(() => {
    const v = stored<number>(ATTEMPTS, 3);
    return Number.isInteger(v) && v >= 1 && v <= TEST_LIMITS.attempts ? v : 3;
  });
  const [choice, setChoice] = usePairState<Choice | null>(null),
    [runs, setRuns] = usePairState<BehaviorRun[]>([]),
    [shownId, setShownId] = usePairState('');
  const [busy, setBusy] = usePairState(false),
    [error, setError] = usePairState<Message>(''),
    [note, setNote] = usePairState<Message>(''),
    [current, setCurrent] = usePairState('');
  const [entries, setEntries] = usePairState<ChangelogEntry[]>([]),
    [entryId, setEntryId] = usePairState('');
  const currentKey = useRef(sessionKey);
  currentKey.current = sessionKey;
  const stopper = useRef<AbortController | null>(null),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stopper.current?.abort();
    };
  }, [sessionKey]);

  useEffect(() => {
    let on = true;
    if (!file) {
      setSet(null);
      return;
    }
    api<OpenDocument>(`/documents/${file.id}`).then(
      open => {
        if (on) setSet({ ...parseTests(open.content), path: file.relativePath });
      },
      e => {
        if (on) {
          setSet(null);
          setError(toMessage(e));
        }
      },
    );
    return () => {
      on = false;
    };
  }, [file?.id, file?.currentHash]);
  useEffect(() => {
    if (tab !== 'diff' || !left || !right) return;
    api<{ workspaces: Workspace[] }>('/workspaces').then(
      r => setFolders(r.workspaces),
      e => setError(toMessage(e)),
    );
    api<ChangelogEntry[]>(`/changelog/entries?workspaceId=${encodeURIComponent(workspaceId)}`).then(setEntries, () =>
      setEntries([]),
    );
  }, [tab, workspaceId, active]);
  useEffect(() => {
    if (!left || !right) return;
    api<BehaviorRun[]>(
      `/behavior/runs?workspaceId=${encodeURIComponent(workspaceId)}&left=${leftHash}&right=${rightHash}`,
    ).then(
      r => {
        setRuns(r);
        setShownId(id => id || r[0]?.id || '');
      },
      () => setRuns([]),
    );
  }, [workspaceId, leftHash, rightHash]);

  const run = runs.find(r => r.id === shownId) || runs[0],
    rows = useMemo(() => (run ? tally(run) : []), [run]);
  const checked = useRegexWork(
    useMemo(
      () =>
        run
          ? {
              kind: 'scan' as const,
              items: run.calls.map(c => ({
                check: c.error ? { must: [], never: [] } : run.tests[c.test],
                text: c.answer,
              })),
            }
          : null,
      [run],
    ),
  );
  const proposed = entries.filter(
      e => e.status === 'proposed' && run && e.evidence.some(x => x.available && behaviorMatches(run, x.change)),
    ),
    entry = proposed.find(e => e.id === entryId) || proposed[0];
  const folder = folders.find(f => f.id === sample),
    sampleOk = sample === NO_FOLDER || !!folder;
  const total = (set?.tests.length || 0) * 2 * attempts,
    left0 = run ? order(run).filter(c => !answered(run, c)).length : 0;
  const pick = (id: string) => {
    setSetId(id);
    keep(SET, id);
  };
  const update = (next: BehaviorRun) => {
    if (live.current) setRuns(all => [next, ...all.filter(r => r.id !== next.id)]);
  };

  async function make() {
    setError('');
    try {
      const taken = new Set(
        documents.filter(d => d.workspaceId === workspaceId).map(d => d.relativePath.toLowerCase()),
      );
      let name = 'AGENTS.tests.md';
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `AGENTS ${i}.tests.md`;
      const made = await api<WorkspaceDocument>(`/workspaces/${workspaceId}/files`, {
        relativePath: name,
        content: say(TESTS_TEMPLATE),
      });
      pick(made.id);
      await created(workspaceId, made.id);
    } catch (e) {
      setError(toMessage(e));
    }
  }
  /** Runs every call of a run that has no answer yet, one at a time. A call that fails stops the run; it can be continued later. */
  async function go(target: BehaviorRun) {
    const stop = new AbortController();
    stopper.current = stop;
    setBusy(true);
    setError('');
    setNote('');
    let state = target;
    try {
      for (const c of order(state).filter(c => !answered(state, c))) {
        if (stop.signal.aborted) break;
        setCurrent(
          L(
            `Đang chạy “${state.tests[c.test].title}”, bản ${c.side.toUpperCase()}, lần ${c.attempt}…`,
            `Running “${state.tests[c.test].title}”, version ${c.side.toUpperCase()}, attempt ${c.attempt}…`,
          ),
        );
        const call = await api<BehaviorCall>(`/behavior/runs/${state.id}/calls`, c, 'POST', stop.signal);
        state = {
          ...state,
          calls: [...state.calls.filter(x => x.test !== c.test || x.side !== c.side || x.attempt !== c.attempt), call],
        };
        update(state);
        if (call.error) {
          setError(call.error);
          break;
        }
      }
    } catch (e) {
      if (!stop.signal.aborted) setError(toMessage(e));
    } finally {
      if (live.current) {
        setBusy(false);
        setCurrent('');
      }
      if (stopper.current === stop) stopper.current = null;
    }
  }
  async function start() {
    if (!set || !choice || !left || !right) return;
    setError('');
    try {
      const made = await api<BehaviorRun>('/behavior/runs', {
        left,
        right,
        leftHash,
        rightHash,
        provider: choice.provider,
        model: choice.model,
        ...(choice.effort ? { effort: choice.effort } : {}),
        attempts,
        tests: set.tests,
        sampleWorkspaceId: sample === NO_FOLDER ? null : sample,
        setName: set.name,
        setPath: set.path,
      });
      if (currentKey.current !== sessionKey) return;
      update(made);
      setShownId(made.id);
      await go(made);
    } catch (e) {
      setError(toMessage(e));
    }
  }
  // Stopping the request stops the agent on the server; the call in progress is not kept.
  const stop = () => stopper.current?.abort();
  async function record() {
    if (!run || !entry) return;
    try {
      const updated = await api<ChangelogEntry>(
        `/changelog/entries/${entry.id}`,
        { workspaceId, runtime: { status: 'controlled', runId: run.id, lang } },
        'PATCH',
      );
      setEntries(all => all.map(e => (e.id === updated.id ? updated : e)));
      setNote(['Đã ghi kết quả vào mục changelog.', 'The result was written to the changelog entry.']);
    } catch (e) {
      setError(toMessage(e));
    }
  }

  return {
    workspaceId,
    L,
    say,
    n,
    tab,
    when,
    agentSaved,
    setAgentSaved,
    files,
    set,
    setSet,
    file,
    folders,
    sample,
    setSample,
    attempts,
    setAttempts,
    choice,
    setChoice,
    runs,
    setShownId,
    busy,
    error,
    note,
    current,
    setEntryId,
    run,
    rows,
    checked,
    proposed,
    entry,
    sampleOk,
    total,
    left0,
    pick,
    make,
    go,
    start,
    stop,
    record,
  };
}
