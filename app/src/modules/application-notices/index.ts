/**
 * Emails to a candidate about the interviews and offers of one application. Both share one
 * daily limit, so a hiring team that proposes, changes and cancels over and over cannot fill
 * someone's inbox in Rolish's name. The candidate's own screens always show every change.
 */
import type { DbOrTx } from '@/lib/db';
import { notifyCandidateOfApplication } from '@/modules/hiring';
import { addOne, countSince } from './queries';

/** Emails in 24 hours about the interviews and offers of one application, together. */
export const CANDIDATE_NOTICES_PER_DAY = 5;
const DAY_MS = 86_400_000;

/** Whether an email may go, and whether it is the last one for now. */
export type NoticeLeave = 'send' | 'last' | 'none';

/**
 * Ask for one email, inside the transaction that holds the application's lock: two changes
 * at the same moment take turns, so the limit holds.
 *
 * `isTimeLost` says that a time the candidate had booked no longer stands. That email always
 * goes and uses up nothing: without it they would turn up for a call that is off. Only the
 * candidate can book a time, so a team cannot make these at will.
 */
export async function askToNotify(
  tx: DbOrTx,
  applicationId: number,
  { now, isTimeLost = false }: { now: Date; isTimeLost?: boolean },
): Promise<NoticeLeave> {
  if (isTimeLost) return 'send';
  const sent = await countSince(tx, applicationId, new Date(now.getTime() - DAY_MS));
  if (sent >= CANDIDATE_NOTICES_PER_DAY) return 'none';
  await addOne(tx, applicationId, now);
  return sent + 1 === CANDIDATE_NOTICES_PER_DAY ? 'last' : 'send';
}

const LAST =
  ' You may get no more emails today about interviews and offers for this application, unless a time you booked is cancelled or moved. Your tracker always shows the latest.';

/** Send what was asked for, once that transaction has committed. */
export async function notifyWithLeave(
  leave: NoticeLeave,
  candidateUserId: number,
  notice: { subject: string; body: string; path: string },
): Promise<void> {
  if (leave === 'none') return;
  await notifyCandidateOfApplication(candidateUserId, {
    ...notice,
    body: leave === 'last' ? `${notice.body}${LAST}` : notice.body,
  });
}
