import { useCallback, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

/** State belongs to an exact comparison, not the lifetime of its presentation. Late setters from another pair are ignored. */
export function useSessionState<T>(key: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const make = () => (typeof initial === 'function' ? (initial as () => T)() : initial);
  const [stored, setStored] = useState(() => ({ key, value: make() }));
  let current = stored;
  if (stored.key !== key) {
    current = { key, value: make() };
    setStored(current);
  }
  const set = useCallback<Dispatch<SetStateAction<T>>>(
    next =>
      setStored(previous => {
        if (previous.key !== key) return previous;
        const value = typeof next === 'function' ? (next as (value: T) => T)(previous.value) : next;
        return Object.is(value, previous.value) ? previous : { key, value };
      }),
    [key],
  );
  return [current.value, set];
}
