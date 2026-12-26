import { getDb, type DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import type { FeedRole } from '@/ports/job-feed';
import {
  applyPostings,
  findRoleByExternalId,
  findRoleOfProvider,
  lockCompanyRoles,
  setRoleClosedAt,
} from './queries';
import { prepareRole, storable } from './sync';

/**
 * Roles posted on Rolish by a hiring user. They are written through the same path as roles
 * read from a job board (`applyPostings`), under their own source name, so matching and
 * every candidate screen treat them exactly like feed roles. Who may post is decided by
 * the caller (the hiring module's guard); this file only stores.
 */

export const ROLISH_PROVIDER = 'kaam' as const;

/** Add a posted role, or update the one with the same `externalId`. */
export async function savePostedRole(
  companyId: number,
  posting: FeedRole,
  options: { now?: Date; tx?: DbOrTx } = {},
): Promise<{ roleId: number; created: boolean; changed: boolean }> {
  const now = options.now ?? new Date();
  const kept = storable([posting]).roles;
  if (kept.length !== 1)
    throw errors.validation('That role could not be stored. Check each field.');
  const work = async (tx: DbOrTx) => {
    await lockCompanyRoles(tx, companyId);
    const { created, updated } = await applyPostings(tx, {
      companyId,
      provider: ROLISH_PROVIDER,
      postings: kept.map(prepareRole),
      now,
      closeMissing: false,
    });
    const row = await findRoleByExternalId(tx, companyId, ROLISH_PROVIDER, posting.externalId);
    if (!row) throw errors.internal('The posted role was not stored.');
    return { roleId: row.id, created: created > 0, changed: created + updated > 0 };
  };
  return options.tx ? work(options.tx) : getDb().transaction(work);
}

/** One role posted on Rolish by this company: its source id and whether it is open. Null otherwise. */
export async function getPostedRoleRef(
  companyId: number,
  roleId: number,
  tx?: DbOrTx,
): Promise<{ externalId: string; isOpen: boolean; postedAt: Date | null } | null> {
  const row = await findRoleOfProvider(tx ?? getDb(), companyId, ROLISH_PROVIDER, roleId);
  return row
    ? { externalId: row.externalId, isOpen: row.closedAt === null, postedAt: row.postedAt }
    : null;
}

/**
 * Close or reopen a role this company posted on Rolish. Returns false, and changes
 * nothing, for any other role: another company's, or one read from a job board.
 */
export async function setPostedRoleOpen(
  companyId: number,
  roleId: number,
  isOpen: boolean,
  options: { now?: Date; tx?: DbOrTx } = {},
): Promise<boolean> {
  const now = options.now ?? new Date();
  const work = async (tx: DbOrTx) => {
    await lockCompanyRoles(tx, companyId);
    const row = await findRoleOfProvider(tx, companyId, ROLISH_PROVIDER, roleId);
    if (!row) return false;
    if ((row.closedAt === null) !== isOpen) {
      await setRoleClosedAt(tx, companyId, roleId, isOpen ? null : now, now);
    }
    return true;
  };
  return options.tx ? work(options.tx) : getDb().transaction(work);
}
