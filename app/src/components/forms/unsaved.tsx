'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { forgetKeptDrafts } from '@/lib/kept-draft';
import { parseUnsaved, sweepUnsaved, unsavedKey, type Texts, type Unsaved } from '@/lib/unsaved';

/** Whose text it is. Null: nobody is signed in here, and nothing is kept. */
const Owner = createContext<number | null>(null);

const listeners = new Set<() => void>();
/** Where the browser stores nothing, for as long as this window is open. */
const memory = new Map<string, string>();
const tell = () => listeners.forEach((listener) => listener());

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}
function write(key: string, value: string | null): void {
  memory.delete(key);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    if (value !== null) memory.set(key, value);
  }
  tell();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}
const warnOfReload = (event: BeforeUnloadEvent) => {
  if (memory.size > 0) event.preventDefault();
};

function sweepStored(owner: number | null): void {
  try {
    sweepUnsaved(localStorage, owner, Date.now());
  } catch {
    // Nothing is stored where storing is not allowed.
  }
}
/** At sign-out: nothing of anybody's stays behind. */
export function forgetUnsaved(): void {
  memory.clear();
  sweepStored(null);
  forgetKeptDrafts();
  tell();
}

/** Around the screens of one signed-in person. What somebody else left here is thrown away. */
export function UnsavedOwner({ id, children }: { id: number; children: ReactNode }) {
  useEffect(() => {
    sweepStored(id);
    // Only where the text is in this window alone can a reload lose it.
    window.addEventListener('beforeunload', warnOfReload);
    return () => window.removeEventListener('beforeunload', warnOfReload);
  }, [id]);
  return <Owner value={id}>{children}</Owner>;
}
/** Put on a page that somebody only reaches when they are no longer here. */
export function ForgetUnsaved() {
  useEffect(forgetUnsaved, []);
  return null;
}

/**
 * What this person typed for `what` and has not saved. `undefined` until the browser has been
 * asked, then null or the text.
 */
export function useUnsaved(what: string): {
  kept: Unsaved | null | undefined;
  keep: (texts: Texts, base: string) => void;
  drop: () => void;
} {
  const owner = useContext(Owner);
  const key = owner === null ? null : unsavedKey(owner, what);
  const raw = useSyncExternalStore(
    subscribe,
    () => (key ? read(key) : null),
    () => undefined,
  );
  const kept = useMemo(() => (raw === undefined ? undefined : parseUnsaved(raw)), [raw]);
  const keep = useCallback(
    (texts: Texts, base: string) => {
      if (key) write(key, JSON.stringify({ texts, base, at: Date.now() } satisfies Unsaved));
    },
    [key],
  );
  const drop = useCallback(() => {
    if (key) write(key, null);
  }, [key]);
  return { kept, keep, drop };
}

/**
 * One box whose words are kept as they are typed, such as a reply. `isBack`: they are from
 * before, and nothing was typed since. Where nobody is signed in it is a box like any other.
 */
export function useKeptText(what: string) {
  const isKept = useContext(Owner) !== null;
  const { kept, keep, drop } = useUnsaved(what);
  // What was typed here belongs to `what`. The same box, shown for something else, has none of it.
  const [typed, setTyped] = useState({ what, text: '', isTouched: false });
  const { text: local, isTouched } = typed.what === what ? typed : { text: '', isTouched: false };
  const setText = (text: string) => {
    setTyped({ what, text, isTouched: true });
    if (text.trim()) keep({ body: text }, '');
    else drop();
  };
  return {
    // While only spaces are left nothing is kept, and the box still shows them.
    text: isKept && (kept || !isTouched) ? (kept?.texts.body ?? '') : local,
    setText,
    clear: () => setText(''),
    backFrom: kept && !isTouched ? unsavedAt(kept) : null,
  };
}

const time = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});
/** "29 Dec, 4:10 pm". Made in the browser only, so it cannot differ from what the server wrote. */
export const unsavedAt = (kept: Unsaved) => time.format(kept.at);
