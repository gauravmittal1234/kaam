'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * What a person has practised and picked, on this device only: a few numbers, never the text.
 */

export interface Kept {
  /** Places in the list. */
  picked: number[];
  of: number;
}
const CHANGED = 'prep-kept';

function read(raw: string | null): Kept | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Kept>;
    if (!Array.isArray(value.picked) || typeof value.of !== 'number') return null;
    return { picked: value.picked.filter((it) => Number.isInteger(it)), of: value.of };
  } catch {
    return null;
  }
}
const stored = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export function useKept(key: string): [Kept | null, (kept: Kept) => void] {
  const raw = useSyncExternalStore(
    (changed) => {
      window.addEventListener('storage', changed);
      window.addEventListener(CHANGED, changed);
      return () => {
        window.removeEventListener('storage', changed);
        window.removeEventListener(CHANGED, changed);
      };
    },
    () => stored(key),
    () => null,
  );
  const keep = useCallback(
    (kept: Kept) => {
      try {
        window.localStorage.setItem(key, JSON.stringify(kept));
      } catch {
        // Storage is full or switched off: it is only not remembered.
      }
      window.dispatchEvent(new Event(CHANGED));
    },
    [key],
  );
  return [read(raw), keep];
}
