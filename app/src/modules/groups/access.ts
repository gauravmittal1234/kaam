import { sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import type { MemberRole } from './constants';
import { loadAccount, loadMembership, type MembershipRow } from './queries';

/**
 * Who may do what in groups. Two rules sit under everything else:
 *
 * 1. Groups are for candidates. Every function a person can reach starts with
 *    `assertCandidate`, which reads the account's kind from the database and refuses a
 *    hiring account. It does not matter what link, id or membership row they hold.
 * 2. A group's posts, members and settings exist only for its current members. To anyone
 *    else the group is "not found".
 */

export const GROUP_NOT_FOUND = 'That group was not found.';

export async function assertCandidate(
  userId: number,
  tx: Sql = sqlPool(),
): Promise<{ displayName: string | null }> {
  const account = await loadAccount(userId, tx);
  if (account?.kind !== 'candidate') throw errors.forbidden();
  return { displayName: account.displayName };
}

/** The caller's current membership of a live group. Anything else is "not found". */
export async function requireMembership(
  tx: Sql,
  userId: number,
  groupId: number,
  options: { lock?: boolean } = {},
): Promise<MembershipRow> {
  const membership = await loadMembership(tx, userId, groupId, options.lock);
  if (!membership?.isActive) throw errors.notFound(GROUP_NOT_FOUND);
  return membership;
}

const RANK: Record<MemberRole, number> = { member: 0, moderator: 1, owner: 2 };

export function canModerate(role: MemberRole): boolean {
  return RANK[role] >= RANK.moderator;
}

export function assertRole(membership: MembershipRow, atLeast: 'moderator' | 'owner'): void {
  if (RANK[membership.role] < RANK[atLeast]) {
    throw errors.forbidden(
      atLeast === 'owner'
        ? 'Only the group’s owner can do that.'
        : 'Only the group’s owner or a moderator can do that.',
    );
  }
}
