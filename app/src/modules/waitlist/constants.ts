import { getConfig } from '@/lib/config';
import { renderNotice, type Notice } from './notice';

/** Job kinds. The handlers are registered in ./jobs.ts. */
export const WAITLIST_MAIL_JOB = 'waitlist.mail';
export const WAITLIST_UPKEEP_JOB = 'waitlist.upkeep';

const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;

// The notice states these: change its words and its version with them.
/** An entry nobody confirmed is deleted after this long, and its link stops working. */
export const CONFIRM_TTL_MS = 2 * DAY_MS;
/** A confirmed entry is deleted this long after joining. */
export const KEEP_MS = 365 * DAY_MS;
/** Request records serve the limits below and nothing else. */
export const REQUESTS_KEPT_MS = 2 * DAY_MS;

export const LIMITS = {
  mailsPerAddressPerDay: 3,
  mailGapMs: 60_000,
  perNetworkPerHour: 10,
  /** For everyone together: nobody can use the form to send mail to thousands of strangers. */
  allPerHour: 300,
  hourMs: HOUR_MS,
} as const;

/** The notice with the names this app was given. A form showing other words is refused. */
export function currentNotice(): Notice {
  return renderNotice(getConfig().waitlist);
}
