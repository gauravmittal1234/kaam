import { normalizeEmail } from '@/lib/auth/codes';
import { errors } from '@/lib/errors';
import type { StaffQueue } from '@/modules/staff';
import {
  countEntries,
  deleteEntry,
  loadConfirmed,
  loadConfirmedIds,
  type WaitlistEntry,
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

export async function listWaitlist(options: { limit?: number } = {}): Promise<{
  confirmed: number;
  unconfirmed: number;
  /** Newest first, only those who confirmed. Of the others staff get the number alone. */
  entries: WaitlistEntry[];
}> {
  const [counts, entries] = await Promise.all([
    countEntries(),
    loadConfirmed(options.limit ?? 200),
  ]);
  return { ...counts, entries };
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
  ]);
  const head = ['id', 'kind', 'name', 'email', 'role_or_company', 'agreed_at', 'confirmed_at'];
  return [[...head, 'notice_version'], ...rows]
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
