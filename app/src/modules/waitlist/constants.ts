import { getConfig } from '@/lib/config';
import { renderNotice, type Notice } from './notice';
import type { WaitlistKind } from './queries';

/** Job kinds. The handlers are registered in ./jobs.ts. */
export const WAITLIST_MAIL_JOB = 'waitlist.mail';
export const WAITLIST_UPKEEP_JOB = 'waitlist.upkeep';

/** How the version of the notice on /invite starts. It tells those entries from the others. */
export const INVITE_NOTICE = 'invite-';

/** The most people one press can tell. */
export const MAX_INVITES = 500;

/** The words of the form. */
export const KIND_LABEL: Record<WaitlistKind, string> = {
  candidate: 'Job seeker',
  hiring: 'Hiring',
  insider: 'Insider',
};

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
  /** Joining and leaving are counted apart, here and below. */
  perNetworkPerHour: 10,
  /** Joining, for everyone together: nobody can use the form to mail thousands of strangers. */
  joinsPerHour: 300,
  /** Of those, for all whose network is not known: the rest is kept for the others. */
  joinsFromUnknownPerHour: 150,
  /** Past this many, a request to leave is still served, but only if its address is here. */
  leavesRecordedPerHour: 300,
  hourMs: HOUR_MS,
} as const;

/** The notice with the names this app was given. A form showing other words is refused. */
export function currentNotice(): Notice {
  return renderNotice(getConfig().waitlist);
}
