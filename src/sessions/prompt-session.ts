import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, request } from '../api';
import { isUsable } from '../components/PromptAIIntegration';
import { fillVariables, variables } from '../document-kind';
import type { DocumentKind } from '../document-kind';
import { toMessage, useUi } from '../settings';
import type { Message } from '../settings';
import type { AIIntegrationState } from '../types';
import type { DocumentComparison } from '../workspace-types';
type Case = { name: string; values: Record<string, string>; expect: string };
type Result = { text: string; from: string };
type Work = { cases: Case[]; at: number; A: Result; B: Result };
type RunResult = {
  text: string;
  success: boolean;
  error?: string;
  latencyMs: number;
  tokensUsed?: number;
  actualModel?: string;
  truncated?: boolean;
};
const empty = (): Work => ({
  cases: [{ name: '', values: {}, expect: '' }],
  at: 0,
  A: { text: '', from: '' },
  B: { text: '', from: '' },
});
const text = (value: any) => (typeof value === 'string' ? value : '');
/** Values and answers belong to one file and stay on this computer; they never go into the prompt file. */
function load(key: string): Work {
  try {
    const saved = JSON.parse(localStorage.getItem(key)!),
      side = (r: any): Result => ({ text: text(r?.text), from: text(r?.from) });
    const cases = saved.cases.map((c: any): Case => ({
      name: text(c?.name),
      expect: text(c?.expect),
      values: Object.fromEntries(Object.entries(c?.values || {}).filter(([, v]) => typeof v === 'string')) as Record<
        string,
        string
      >,
    }));
    if (cases.length)
      return {
        cases,
        at: Number.isInteger(saved.at) && cases[saved.at] ? saved.at : 0,
        A: side(saved.A),
        B: side(saved.B),
      };
  } catch {
    /* First use or damaged storage. */
  }
  return empty();
}

type Pane = 'fill' | 'run' | 'outline' | 'preview';
type PromptState = {
  pick: Pane;
  work: Work;
  note: Message;
  providers: AIIntegrationState;
  provider: string;
  model: string;
  busy: '' | 'A' | 'B';
  error: Message;
  diff: DocumentComparison | null;
};
export function usePromptSession({
  documentId,
  value,
  kind,
}: {
  documentId: string;
  value: string;
  kind: DocumentKind;
}) {
  const { L, say, n, adv } = useUi(),
    key = `prompt-work-${documentId}`;
  const panes: Pane[] = kind === 'prompt' ? ['fill', 'run', 'outline'] : ['preview', 'outline'];
  const entries = useRef(new Map<string, PromptState>()),
    [, redraw] = useState(0);
  const entry = (id: string): PromptState => {
    let found = entries.current.get(id);
    if (!found) {
      found = {
        pick: 'preview',
        work: load(`prompt-work-${id}`),
        note: '',
        providers: { providers: {} },
        provider: '',
        model: '',
        busy: '',
        error: '',
        diff: null,
      };
      entries.current.set(id, found);
    }
    return found;
  };
  const currentState = entry(documentId);
  function setter<K extends keyof PromptState>(field: K) {
    return (value: React.SetStateAction<PromptState[K]>) => {
      const previous = entry(documentId),
        next = typeof value === 'function' ? (value as (v: PromptState[K]) => PromptState[K])(previous[field]) : value;
      entries.current.set(documentId, { ...previous, [field]: next });
      redraw(n => n + 1);
    };
  }
  const { pick, work, note, providers, provider, model, busy, error, diff } = currentState;
  const setPick = setter('pick'),
    setWork = setter('work'),
    setNote = setter('note'),
    setProviders = setter('providers'),
    setProvider = setter('provider'),
    setModel = setter('model'),
    setBusy = setter('busy'),
    setError = setter('error'),
    setDiff = setter('diff');
  const pane = panes.includes(pick) ? pick : panes[0];
  const names = useMemo(() => variables(value), [value]),
    current = work.cases[work.at],
    filled = fillVariables(value, current.values),
    left = variables(filled);
  /** The per-document buffer remains authoritative when storage fails or an answer arrives after another file opens. */
  function update(change: (w: Work) => Work) {
    const next = change(entry(documentId).work);
    setWork(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setNote([
        'Không lưu được giá trị trên máy này; chúng sẽ mất khi đóng app.',
        'These values could not be stored on this computer and will be lost when the app closes.',
      ]);
    }
  }
  const edit = (patch: Partial<Case>) =>
    update(w => ({ ...w, cases: w.cases.map((c, i) => (i === w.at ? { ...c, ...patch } : c)) }));
  useEffect(() => {
    setNote('');
  }, [value, work]);
  useEffect(() => {
    setDiff(null);
  }, [work.A.text, work.B.text]);
  useEffect(() => {
    if (pane !== 'run') return;
    request<AIIntegrationState>('/api/ai/state').then(
      state => {
        setProviders(state);
        const first = Object.entries(state.providers).find(([, p]) => isUsable(p));
        if (!provider && first) {
          setProvider(first[0]);
          setModel(first[1].defaultModel);
        }
      },
      e => setError(toMessage(e)),
    );
  }, [pane, documentId]);
  async function run(side: 'A' | 'B') {
    if (entry(documentId).busy) return;
    setBusy(side);
    setError('');
    try {
      const result = await request<RunResult>('/api/ai/run', { provider, model, text: filled });
      if (!result.success) {
        setError(result.error || ['Lần chạy thất bại.', 'The run failed.']);
        return;
      }
      const from = [
        `${provider}/${result.actualModel || model}`,
        current.name || `${L('Bộ', 'Set')} ${work.at + 1}`,
        `${n(Math.round(result.latencyMs / 100) / 10)} s`,
        result.tokensUsed !== undefined && `${n(result.tokensUsed)} token`,
        result.truncated && L('bị cắt vì hết giới hạn độ dài', 'cut off at the length limit'),
      ]
        .filter(Boolean)
        .join(' · ');
      update(w => ({ ...w, [side]: { text: result.text, from } }));
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setBusy('');
    }
  }
  const expected = current.expect
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean),
    usable = Object.values(providers.providers).some(isUsable);
  const has = (answer: string, wanted: string) =>
    answer.normalize('NFC').toLocaleLowerCase().includes(wanted.normalize('NFC').toLocaleLowerCase());
  async function compareAnswers() {
    const { A, B } = work;
    try {
      const result = await api<DocumentComparison>('/diff', {
        left: { kind: 'text', text: A.text },
        right: { kind: 'text', text: B.text },
      });
      const current = entry(documentId).work;
      if (current.A.text === A.text && current.B.text === B.text) setDiff(result);
    } catch (e) {
      setError(toMessage(e));
    }
  }
  return {
    documentId,
    kind,
    L,
    say,
    n,
    adv,
    panes,
    pane,
    setPick,
    work,
    note,
    setNote,
    providers,
    provider,
    setProvider,
    model,
    setModel,
    busy,
    error,
    diff,
    names,
    current,
    filled,
    left,
    update,
    edit,
    run,
    expected,
    usable,
    has,
    compareAnswers,
  };
}
