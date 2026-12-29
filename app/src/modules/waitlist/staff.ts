import { normalizeEmail } from '@/lib/auth/codes';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { enqueueIn } from '@/lib/jobs/queue';
import type { StaffQueue } from '@/modules/staff';
import { WAITLIST_MAIL_JOB } from './constants';
import {
  countEntries,
  countToInvite,
  deleteEntry,
  loadConfirmed,
  loadConfirmedIds,
  markInvited,
  type WaitlistEntry,
  type WaitlistKind,
} from './queries';

export type { WaitlistEntry } from './queries';

/** For the staff desk only. These check no user: the caller has checked for staff. */

/** Shared with the alerts. Joining is no emergency: at most one email a day for it alone. */
export const waitlistQueue: StaffQueue = {
  key: 'waitlist',
  label: 'Waitlist',
  quietMinutes: 24 * 60,
  load: async () => (await loadConfirmedIds(5000)).map((id) => ({ id, clocks: [] })),
};

/** While Rolish is private nobody is told it is open for them unless they can sign in. */
function whoMayEnter(): string[] | null {
  const { invitedEmails } = getConfig();
  return invitedEmails && [...invitedEmails];
}

export async function listWaitlist(options: { limit?: number } = {}): Promise<{
  confirmed: number;
  unconfirmed: number;
  /** Newest first, only those who confirmed. Of the others staff get the number alone. */
  entries: WaitlistEntry[];
  /** Confirmed, and not told yet that they can come in. */
  toInvite: Record<WaitlistKind, number>;
}> {
  const [counts, entries, toInvite] = await Promise.all([
    countEntries(),
    loadConfirmed(options.limit ?? 200),
    countToInvite(whoMayEnter()),
  ]);
  return { ...counts, entries, toInvite };
}

/**
 * Tell the next people in line that Rolish is open for them. One email each, ever: who was
 * told is stored with the email's job, in one step. Answers how many.
 */
export async function inviteFromWaitlist(
  { kind, count }: { kind: WaitlistKind; count: number },
  { now = new Date() }: { now?: Date } = {},
): Promise<number> {
  return getDb().transaction(async (tx) => {
    const ids = await markInvited(tx, kind, count, now, whoMayEnter());
    for (const entryId of ids) await enqueueIn(tx, WAITLIST_MAIL_JOB, { entryId, about: 'open' });
    return ids.length;
  });
}

/** A spreadsheet runs a cell that starts with one of these; a leading ' makes it plain text. */
const RUNS = /^[\s]*[=+\-@\t\r]/;
function cell(value: string | null): string {
  const text = value ?? '';
  return `"${(RUNS.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
}

/** Everyone who confirmed, as CSV. Nobody else has agreed to hear from us. */
export async function exportWaitlist(): Promise<string> {
  const entries = await loadConfirmed(100_000);
  const rows = entries.map((entry) => [
    String(entry.id),
    entry.kind,
    entry.name,
    entry.email,
    entry.wanted,
    entry.consentedAt.toISOString(),
    entry.confirmedAt.toISOString(),
    entry.noticeVersion,
    entry.invitedAt?.toISOString() ?? null,
  ]);
  const head = ['id', 'kind', 'name', 'email', 'role_or_company', 'agreed_at', 'confirmed_at'];
  return [[...head, 'notice_version', 'invited_at'], ...rows]
    .map((row) => `${row.map(cell).join(',')}\r\n`)
    .join('');
}

export async function deleteWaitlistEntry(id: number): Promise<void> {
  if ((await deleteEntry('id', id)) === null) {
    throw errors.notFound('That entry was not found. It may have been deleted already.');
  }
}

/** For someone who wrote to us instead of using a link. */
export async function deleteWaitlistByEmail(email: string): Promise<void> {
  if ((await deleteEntry('email', normalizeEmail(email))) === null) {
    throw errors.notFound('No entry has that address.');
  }
}
