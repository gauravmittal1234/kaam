/**
 * Text somebody has typed and not saved yet, kept in this browser for this person alone. It is
 * never sent anywhere: it is there so that a press on a link, the back button or a reload does
 * not lose it. Cleared when it is saved, when it is dropped and at sign-out.
 */

const PREFIX = 'rolish-unsaved:';
/** After this long nobody is coming back for it. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export type Texts = Record<string, string>;

export interface Unsaved {
  texts: Texts;
  /** Names what was saved when they began, so that a newer one is never written over unseen. */
  base: string;
  /** When they last typed. */
  at: number;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export const unsavedKey = (owner: number, what: string) => `${PREFIX}${owner}:${what}`;

/** `now` leaves out what is too old. */
export function parseUnsaved(raw: string | null | undefined, now = 0): Unsaved | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Unsaved> | null;
    if (!value || typeof value.base !== 'string' || typeof value.at !== 'number') return null;
    if (now - value.at > KEEP_MS || typeof value.texts !== 'object' || !value.texts) return null;
    if (!Object.values(value.texts).every((text) => typeof text === 'string')) return null;
    return { texts: value.texts, base: value.base, at: value.at };
  } catch {
    return null;
  }
}

const keysIn = (store: Store) =>
  Array.from({ length: store.length }, (_, at) => store.key(at)).filter(
    (key): key is string => key?.startsWith(PREFIX) ?? false,
  );

/** What anybody but `owner` left here, and what is too old. With no owner: everything. */
export function sweepUnsaved(store: Store, owner: number | null, now: number): void {
  for (const key of keysIn(store)) {
    const isTheirs = owner !== null && key.startsWith(`${PREFIX}${owner}:`);
    if (!isTheirs || !parseUnsaved(store.getItem(key), now)) store.removeItem(key);
  }
}

/**
 * The program writes the first line of an email ("Hi Priya,") and changes it with who gets it.
 * Where that is all that changed under somebody's text, their text takes the new line too. A
 * first line of their own stays.
 */
export function withOpening(text: string, before: string, now: string): string {
  const [first = '', ...rest] = text.split('\n');
  return first === before && before !== now ? [now, ...rest].join('\n') : text;
}
