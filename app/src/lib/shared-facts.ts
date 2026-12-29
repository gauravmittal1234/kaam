import { z } from 'zod';

/**
 * What a candidate may tell a hiring team besides the pitch: when they could start, where they
 * live and whether they would move. Each goes only when they tick it, in the words shown to
 * them, and is kept with the application as it was. Never pay.
 */
export interface SharedFacts {
  /** Null: not shared. */
  noticeDays: number | null;
  city: string | null;
  /** False: they did not say so. It does not mean they would not. */
  isOpenToMove: boolean;
}

export const NOTHING_SHARED: SharedFacts = { noticeDays: null, city: null, isOpenToMove: false };
export const CITY_LIMIT = 80;

export const sharedFactsSchema = z.object({
  noticeDays: z.number().int().min(0).max(365).nullable(),
  city: z
    .string()
    .transform((value) => value.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim())
    .pipe(z.string().max(CITY_LIMIT, `Keep the city under ${CITY_LIMIT} characters.`))
    .transform((value) => value || null)
    .nullable(),
  isOpenToMove: z.boolean(),
});

export const noticeText = (days: number): string =>
  days === 0 ? 'Can join immediately' : `${days} days’ notice`;

/** Only what was shared, in a fixed order. Empty: nothing was. */
export function sharedText({ noticeDays, city, isOpenToMove }: SharedFacts): string[] {
  return [
    noticeDays === null ? null : noticeText(noticeDays),
    city,
    isOpenToMove ? 'Open to moving' : null,
  ].filter((text) => text !== null);
}

/** For an application's own page, which says plainly what was not shared. */
export function sharedTextInFull(facts: SharedFacts): string[] {
  return [
    facts.noticeDays === null ? 'Notice period: not shared' : noticeText(facts.noticeDays),
    facts.city ?? 'City: not shared',
    ...(facts.isOpenToMove ? ['Open to moving'] : []),
  ];
}
