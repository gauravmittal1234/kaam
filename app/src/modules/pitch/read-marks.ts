'use client';

import { useSyncExternalStore } from 'react';
import type { DocKind } from './schema';

/**
 * Which documents of a pitch somebody has opened, by version: a changed text counts as not
 * opened. Kept in this browser only. It stops nothing: it is there so that sending something
 * unread is a choice and not an oversight.
 */
const keyOf = (pitchId: number) => `rolish-read-${pitchId}`;
const markOf = (kind: DocKind, versionNo: number) => `${kind}.${versionNo}`;
const listeners = new Set<() => void>();
/** Where the browser keeps nothing, for as long as the page is open. */
const memory = new Map<string, string>();

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? '';
  } catch {
    return memory.get(key) ?? '';
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

export function markOpened(pitchId: number, kind: DocKind, versionNo: number): void {
  const key = keyOf(pitchId);
  const marks = read(key).split(' ').filter(Boolean);
  const mark = markOf(kind, versionNo);
  if (marks.includes(mark)) return;
  // Only the latest version of each is worth keeping.
  const next = [...marks.filter((one) => !one.startsWith(`${kind}.`)), mark].join(' ');
  memory.set(key, next);
  try {
    localStorage.setItem(key, next);
  } catch {
    // Kept in memory above.
  }
  for (const listener of listeners) listener();
}

/** Whether each was opened as it is now. Null until the browser has been asked. */
export function useOpened(
  pitchId: number,
  docs: { kind: DocKind; versionNo: number }[],
): Partial<Record<DocKind, boolean>> | null {
  const marks = useSyncExternalStore(
    subscribe,
    () => read(keyOf(pitchId)),
    () => null,
  );
  if (marks === null) return null;
  const list = marks.split(' ');
  return Object.fromEntries(
    docs.map(({ kind, versionNo }) => [kind, list.includes(markOf(kind, versionNo))]),
  );
}
