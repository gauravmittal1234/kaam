import { randomBytes } from 'node:crypto';
import { fromIndiaClock, indiaDate } from '@/lib/india-time';

/** The rules of the loops that need no database. */

/** Pitches for each of the two, when a friend sends a first one. */
export const GIFT_PITCHES = 2;
/** Friends one person can be given something for in a calendar year, in India. */
export const REWARDED_FRIENDS_A_YEAR = 10;
/** Past this many in a day a link is no longer counted: the number is a help, not a meter. */
export const VISITS_COUNTED_A_DAY = 500;

/** 18 random bytes: nobody guesses it, and it says nothing about anybody. */
export const newCode = (): string => randomBytes(18).toString('base64url');
const CODE = /^[A-Za-z0-9_-]{24}$/;
export const isCode = (value: unknown): value is string =>
  typeof value === 'string' && CODE.test(value);

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const isPageToken = (value: unknown): value is string =>
  typeof value === 'string' && TOKEN.test(value);

const GOOGLE = new Set(['gmail.com', 'googlemail.com']);

/**
 * The inbox behind an address: "A.sha+jobs@googlemail.com" and "asha@gmail.com" are one. Used to
 * tell whether an invited friend is somebody new, and never kept.
 */
export function inboxOf(email: string): string {
  const at = email.lastIndexOf('@');
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  const name = (email.slice(0, at).trim().toLowerCase().split('+')[0] ?? '').trim();
  return GOOGLE.has(domain) ? `${name.replaceAll('.', '')}@gmail.com` : `${name}@${domain}`;
}

/** Is this new account somebody new, and not the inviter or a person who was here before? */
export function isSomebodyNew(
  friend: string,
  { inviter, others }: { inviter: string; others: readonly string[] },
): boolean {
  const inbox = inboxOf(friend);
  return ![inviter, ...others].some((address) => inboxOf(address) === inbox);
}

/** The start of the calendar year in India that this moment is in. */
export function yearStart(now: Date): Date {
  return fromIndiaClock(`${indiaDate(now).slice(0, 4)}-01-01T00:00`) as Date;
}

/** Only the first name ever crosses from one person to another. Null when there is none yet. */
export function firstNameOf(fullName: string | null | undefined): string | null {
  const [first] = (fullName ?? '').trim().split(/\s+/);
  return first ? first.slice(0, 40) : null;
}
