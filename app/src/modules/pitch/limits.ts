import { isCareersAddress, RECIPIENT_WEEKLY_CAP_DAYS } from './recipients';

/**
 * How often Rolish lets a new pitch reach one address. The rule is written here once: the
 * route shown before drafting, the approval and the send all ask it, the last two under a
 * lock. Pure: the caller brings what went to the address lately.
 *
 * A person has one new pitch a week through Rolish, from anybody. An inbox for applications
 * is there to be written to by many: one a week from each candidate, and so many a day in all.
 */

/** New pitches a day to one shared inbox, from everybody together. */
export const SHARED_INBOX_PITCHES_PER_DAY = 10;

const DAY_MS = 24 * 60 * 60 * 1000;

/** An address as the same mailbox is known under any "+tag": lower case, tag removed. */
export function mailboxOf(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/\+[^@]*@/, '@');
}

/**
 * Whether many people read this address: careers@, jobs@ and the like. Decided from the
 * address alone, never from the kind of recipient somebody chose for it. Otherwise calling a
 * person "careers inbox" would take the one-a-week rule off them.
 */
export const isSharedInbox = (email: string): boolean => isCareersAddress(mailboxOf(email));

/** A pitch that went to the address, or is with a mailbox right now. */
export interface PitchToAddress {
  userId: number;
  pitchId: number;
  at: Date;
}

export interface NotYet {
  email: string;
  /** From when this pitch may go to it. */
  from: Date;
  /** Somebody wrote to this person, this candidate wrote to the inbox, or the inbox had its fill. */
  why: 'person' | 'you' | 'full';
}

/** How far back `lately` must reach for `notYet`. */
export const lookBackFrom = (now: Date): Date =>
  new Date(now.getTime() - RECIPIENT_WEEKLY_CAP_DAYS * DAY_MS);

/** Null: a new pitch of this candidate can go to the address now. `lately` leaves out this pitch. */
export function notYet(
  email: string,
  lately: PitchToAddress[],
  userId: number,
  now: Date,
): NotYet | null {
  const since = lookBackFrom(now);
  const week = lately
    .filter((item) => item.at > since)
    .sort((a, b) => b.at.getTime() - a.at.getTime());
  const isShared = isSharedInbox(email);
  const last = isShared ? week.find((item) => item.userId === userId) : week[0];
  const waits: NotYet[] = [];
  if (last) {
    waits.push({
      email,
      from: new Date(last.at.getTime() + RECIPIENT_WEEKLY_CAP_DAYS * DAY_MS),
      why: isShared ? 'you' : 'person',
    });
  }
  if (isShared) {
    const dayAgo = now.getTime() - DAY_MS;
    // Each pitch once, by its newest email.
    const today = [...new Map(week.toReversed().map((item) => [item.pitchId, item])).values()]
      .filter((item) => item.at.getTime() > dayAgo)
      .sort((a, b) => b.at.getTime() - a.at.getTime());
    const tenth = today[SHARED_INBOX_PITCHES_PER_DAY - 1];
    if (tenth) waits.push({ email, from: new Date(tenth.at.getTime() + DAY_MS), why: 'full' });
  }
  return waits.sort((a, b) => b.from.getTime() - a.from.getTime())[0] ?? null;
}

/** "5 Jan", in India. */
export const freeDay = (date: Date): string =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date);

/** Why it cannot go today and from when it can, for the candidate. */
export function notYetText({ email, from, why }: NotYet): string {
  const day = freeDay(from);
  if (why === 'you')
    return `You have already written to ${email} this week, and each candidate can send it one new pitch a week. This one can go from ${day}, or choose someone else.`;
  if (why === 'full')
    return `${email} has had ${SHARED_INBOX_PITCHES_PER_DAY} new pitches through Rolish in the last 24 hours, which is the most we send one inbox in a day. This one can go from ${day}, or choose someone else.`;
  return `${email} has already had a pitch through Rolish this week, and we hold to one a week per person. This one can go from ${day}, or choose someone else.`;
}
