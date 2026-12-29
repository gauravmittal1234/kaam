'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * What somebody is writing, kept in this browser until it is sent: closing the page by mistake
 * loses nothing. It is kept under the person's own number, so whoever signs in here next is never
 * shown it, and signing out removes all of it (`forgetKeptDrafts`). Nothing goes to the server.
 */

const PREFIX = 'rolish-draft:';
/** Older than this it is no longer what they are writing. */
const KEEP_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const CHANGED = 'rolish-draft';

export const draftKey = (name: string, person: number) => `${PREFIX}${person}:${name}`;

/** What was kept, or null: nothing there, too old, or not something `read` knows. */
export function readDraft<T>(
  raw: string | null,
  read: (value: unknown) => T | null,
  now: number,
): T | null {
  if (!raw) return null;
  try {
    const { at, value } = JSON.parse(raw) as { at?: unknown; value?: unknown };
    if (typeof at !== 'number' || now - at > KEEP_DAYS * DAY_MS) return null;
    return read(value);
  } catch {
    return null;
  }
}

const stored = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
/** Null removes it. A browser that keeps nothing only does not remember. */
function store(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage is full or switched off: "Draft kept" is then not said.
  }
  window.dispatchEvent(new Event(CHANGED));
}
function subscribe(changed: () => void) {
  window.addEventListener('storage', changed);
  window.addEventListener(CHANGED, changed);
  return () => {
    window.removeEventListener('storage', changed);
    window.removeEventListener(CHANGED, changed);
  };
}

/** Every draft kept in this browser goes. Called when somebody signs out. */
export function forgetKeptDrafts(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // Nothing could be kept either.
  }
}

export interface KeptDraftOptions<T> {
  /** What is being written, such as `role` or `pitch-12`: one draft for each. Null keeps none. */
  name: string | null;
  /** Whose it is: the id of the signed-in person. */
  person: number;
  /** The form as it is now. Anything that survives JSON. */
  value: T;
  /** The form as it opened. The same as this again is nothing to keep. */
  start: T;
  /** Makes sense of what was kept, maybe by an older version of the form. Null: leave it. */
  read: (value: unknown) => T | null;
  /** Puts what was kept back into the form, once, right after the page has opened. */
  restore: (value: T) => void;
}
export interface KeptDraft {
  /** What is in the form is kept in this browser right now. */
  isKept: boolean;
  /** This page opened with a draft from before. */
  isFound: boolean;
  /** It has been sent, or they start over: nothing is kept until the next change. */
  clear: () => void;
}

export function useKeptDraft<T>({
  name,
  person,
  value,
  start,
  read,
  restore,
}: KeptDraftOptions<T>): KeptDraft {
  const key = name === null ? null : draftKey(name, person);
  const [isFound, setFound] = useState(false);
  const isKept = useSyncExternalStore(
    subscribe,
    () => key !== null && stored(key) !== null,
    () => false,
  );
  const latest = useRef({ read, restore, start });
  const last = useRef(value);
  useEffect(() => {
    latest.current = { read, restore, start };
  });

  // The browser is asked only after the first drawing, which has to match the server's.
  useEffect(() => {
    if (key === null) return;
    const raw = stored(key);
    const found = readDraft(raw, latest.current.read, Date.now());
    if (found !== null) {
      latest.current.restore(found);
      setFound(true);
    } else if (raw !== null) store(key, null);
  }, [key]);

  useEffect(() => {
    if (Object.is(last.current, value)) return;
    last.current = value;
    if (key === null) return;
    const isSame = JSON.stringify(value) === JSON.stringify(latest.current.start);
    store(key, isSame ? null : JSON.stringify({ at: Date.now(), value }));
  }, [key, value]);

  const clear = useCallback(() => {
    if (key !== null) store(key, null);
    setFound(false);
  }, [key]);
  return { isKept, isFound, clear };
}
