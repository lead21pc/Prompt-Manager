import { useEffect, useMemo, useState } from 'react';
import type { Check, CheckScan } from './check-sets';
import type { Pair } from './settings';

export type RegexJob =
  | { kind: 'scan'; items: { check: Pick<Check, 'must' | 'never'>; text: string }[] }
  | { kind: 'filter'; pattern: string; items: string[][] };
export type RegexResult = { scans?: CheckScan[]; matches?: boolean[] };
const TIMEOUT: Pair = [
  'Phép soát regex mất quá nhiều thời gian và đã dừng. Hãy viết regex đơn giản hơn.',
  'The regex check took too long and was stopped. Use a simpler expression.',
];
const FAILED: Pair = ['Không chạy được phép soát regex.', 'The regex check could not run.'];

/** User expressions never run on the window's thread. A changed input or a deadline terminates its worker. */
export function useRegexWork(job: RegexJob | null) {
  const key = useMemo(() => (job ? JSON.stringify(job) : ''), [job]);
  const [state, setState] = useState<{ key: string; result?: RegexResult; error?: Pair }>({ key: '' });
  useEffect(() => {
    if (!job) return;
    let worker: Worker | undefined,
      timer: ReturnType<typeof setTimeout>,
      active = true;
    const finish = (result?: RegexResult, error?: Pair) => {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      worker?.terminate();
      setState({ key, result, error });
    };
    try {
      worker = new Worker(new URL('./regex-worker.ts', import.meta.url), { type: 'module' });
      timer = setTimeout(() => finish(undefined, FAILED), 5000);
      worker.onmessage = event => {
        if (!active) return;
        if (event.data.ready) {
          clearTimeout(timer);
          timer = setTimeout(() => finish(undefined, TIMEOUT), 1000);
          worker!.postMessage(job);
        } else finish(event.data.result, event.data.error ? FAILED : undefined);
      };
      worker.onerror = event => {
        event.preventDefault();
        finish(undefined, FAILED);
      };
    } catch {
      finish(undefined, FAILED);
    }
    return () => {
      active = false;
      clearTimeout(timer);
      worker?.terminate();
    };
  }, [key]);
  const current = state.key === key ? state : undefined;
  return { result: current?.result, error: current?.error, pending: !!key && !current?.result && !current?.error };
}
