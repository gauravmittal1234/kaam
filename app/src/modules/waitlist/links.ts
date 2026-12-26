import { recordAudit } from '@/lib/audit';
import { getLogger } from '@/lib/logger';
import { KEEP_MS, REQUESTS_KEPT_MS } from './constants';
import { confirm, deleteEntry, deleteOld, hasLeaveHash, loadByConfirmHash } from './queries';
import { hashFromLink } from './tokens';

/**
 * What the links in the emails do. Opening one only reads: mail scanners open links. The
 * button on the page does the work.
 */

export type ConfirmLink = 'ready' | 'confirmed' | 'dead';

export async function readConfirmLink(
  token: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<ConfirmLink> {
  const hash = hashFromLink(token);
  const entry = hash && (await loadByConfirmHash(hash));
  if (!entry) return 'dead';
  if (entry.confirmedAt) return 'confirmed';
  return entry.expiresAt > now ? 'ready' : 'dead';
}

/** True when the place is confirmed, by this press or an earlier one. */
export async function confirmEntry(
  token: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<boolean> {
  const hash = hashFromLink(token);
  return hash !== null && (await confirm(hash, now));
}

export async function readLeaveLink(token: string): Promise<boolean> {
  const hash = hashFromLink(token);
  return hash !== null && (await hasLeaveHash(hash));
}

/** Delete the entry. True when there was one. */
export async function leaveWaitlist(token: string): Promise<boolean> {
  const hash = hashFromLink(token);
  const id = hash && (await deleteEntry('leave_token_hash', hash));
  if (!id) return false;
  await recordAudit({ action: 'waitlist.left', subjectType: 'waitlist_entry', subjectId: id });
  return true;
}

/** Run by the worker every hour: keep the promises in the notice about how long. */
export async function runWaitlistUpkeep({ now = new Date() }: { now?: Date } = {}): Promise<void> {
  const deleted = await deleteOld({
    expired: now,
    joined: new Date(now.getTime() - KEEP_MS),
    requests: new Date(now.getTime() - REQUESTS_KEPT_MS),
  });
  if (deleted.unconfirmed + deleted.old > 0) getLogger().info('waitlist.deleted', deleted);
}
