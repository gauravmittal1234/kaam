/**
 * What is open on this server, for this person. A part that cannot be used yet is not shown in a
 * menu, a tab or a search; it shows by itself on the day its switch is on. Somebody who already
 * has something there keeps their way in. This is the one place that decides it.
 *
 * FOR CANDIDATES ONLY, like the two modules it asks: a hiring account is refused by both.
 */
import { cache } from 'react';
import { hasInsiderPlace, isBookingOn } from '@/modules/insiders';
import { hasNotesPlace, isRecorderOut } from '@/modules/notetaker';

export interface Openings {
  /** Payments are on, or the person is an insider or has a session. */
  insiders: boolean;
  /** The recorder can be added from the store, or the person has a recording or a browser. */
  interviewNotes: boolean;
}

/** Looked up once a request, however many parts of the page ask. */
export const getOpenings = cache(async (userId: number): Promise<Openings> => {
  const [insiders, interviewNotes] = await Promise.all([
    isBookingOn() || hasInsiderPlace(userId),
    isRecorderOut() || hasNotesPlace(userId),
  ]);
  return { insiders, interviewNotes };
});
