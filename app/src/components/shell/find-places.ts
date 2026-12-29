import type { IconName } from '@/components/ui';

export interface Place {
  href: string;
  label: string;
  icon: IconName;
  /** What else it is looked for by: “logo” finds the page of the company. */
  words?: string;
}

/** Something of the person's own that a search found: an applicant, a role. */
export interface FoundItem extends Place {
  /** What tells it apart: the role an applicant is for. */
  hint: string;
}

/** Looks for the person's own things. Runs on the server, as them. */
export type FindItems = (
  typed: string,
) => Promise<{ ok: true; found: FoundItem[] } | { ok: false; error: string }>;

/** Pages with a word, or something on them, that starts with what was typed, in their own order. All of them for nothing. */
export function findPlaces(places: Place[], typed: string): Place[] {
  const wanted = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return places.filter(({ label, words: others = '' }) => {
    const words = `${label} ${others}`.toLowerCase().split(/\s+/);
    return wanted.every((part) => words.some((word) => word.startsWith(part)));
  });
}
