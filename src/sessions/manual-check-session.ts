import type { Message } from '../settings';
import { useSessionState } from './session-state';
/** of: what the answer was given against, the question's own wording and, when it compares, version B. Answers from before it was kept have none. */
export type Answer = { ok: boolean; note: string; of?: string };
export type Answers = Record<string, Answer>;
const read = (key: string): Answers => {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    return Object.fromEntries(
      Object.entries(value).filter(
        ([, a]: any) =>
          typeof a?.ok === 'boolean' && typeof a.note === 'string' && (a.of === undefined || typeof a.of === 'string'),
      ),
    ) as Answers;
  } catch {
    return {};
  }
};
export function useManualCheckSession(key: string) {
  const [answers, setAnswers] = useSessionState<Answers>(key, () => read(key));
  const [note, setNote] = useSessionState<Message>(key, '');
  return { answers, setAnswers, note, setNote };
}
