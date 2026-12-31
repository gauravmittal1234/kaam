import type { IconName } from '@/components/ui';

export interface Place {
  href: string;
  label: string;
  icon: IconName;
  /** What else it is looked for by: “logo” finds the page of the company. */
  words?: string;
  /** Shown only once something is typed: the open list is not longer for it. */
  isTyped?: boolean;
}

/** What else the page behind Help is looked for by. */
export const HELP_WORDS = 'how rolish works questions';

/** Something of the person's own that a search found: an applicant, a role. */
export interface FoundItem extends Place {
  /** What tells it apart: the role an applicant is for. */
  hint: string;
  /** Exactly what was looked for, or their own application: it stands above everything else. */
  isFirst?: boolean;
}

/** Looks for the person's own things. Runs on the server, as them. */
export type FindItems = (
  typed: string,
) => Promise<{ ok: true; found: FoundItem[] } | { ok: false; error: string }>;

/**
 * What a search shows, in order: their own things and what has exactly the name that was typed,
 * the search for the words, and then the rest. Enter takes the first.
 */
export function orderResults<Row extends Place & { hint?: string; isFirst?: boolean }>(
  words: string,
  { search, found, pages }: { search: Row | null; found: Row[]; pages: Row[] },
): Row[] {
  const isExact = ({ label }: Row) => label.toLowerCase() === words.toLowerCase();
  const isTop = (row: Row) => row.isFirst || (words !== '' && isExact(row));
  return [
    ...found.filter(isTop),
    ...pages.filter(isTop),
    ...(search ? [search] : []),
    ...found.filter((row) => !isTop(row)),
    ...pages.filter((row) => !isTop(row)),
  ];
}

/** Pages with a word, or something on them, that starts with what was typed, in their own order. All of them for nothing. */
export function findPlaces(places: Place[], typed: string): Place[] {
  const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return places.filter(({ label, words: others = '', isTyped }) => {
    if (wanted.length === 0) return !isTyped;
    const words = `${label} ${others}`.toLowerCase().split(/\s+/);
    return wanted.every((part) => words.some((word) => word.startsWith(part)));
  });
}
