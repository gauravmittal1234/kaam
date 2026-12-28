import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import type { FeedRole } from '@/ports/job-feed';
import { writePrivateRole } from './queries';
import { prepareRole, storable } from './sync';

/**
 * Roles that belong to one candidate: a job they pasted ('added'), or the work they would do
 * at a company that has posted nothing ('direct'). They are rows like any other, so a pitch,
 * the tracker, preparation and offers work on them unchanged. What keeps them private:
 * `getRole` answers only their owner, and nothing that lists or counts roles reads them.
 */
export async function savePrivateRole(
  tx: DbOrTx,
  input: {
    ownerUserId: number;
    companyId: number;
    provider: 'added' | 'direct';
    /** The id of the row this is the same job as, from `findAddedRole`. */
    sameAs?: number | null;
    /** `externalId` need only be unique for this person. `applyUrl` may be empty. */
    role: FeedRole;
    now: Date;
  },
): Promise<{ roleId: number; created: boolean }> {
  const { role, ...rest } = input;
  const externalId = `u${input.ownerUserId}-${role.externalId}`.slice(0, 200);
  // The last check is the one shared roles get, which wants a link: it is given back after.
  const kept = storable([
    { ...role, externalId, applyUrl: role.applyUrl || 'https://none.invalid/' },
  ]).roles[0];
  if (!kept) throw errors.validation('That job could not be saved. Check each field.');
  const prepared = prepareRole({ ...kept, applyUrl: role.applyUrl });
  const { id, created } = await writePrivateRole(tx, { ...rest, role: prepared });
  return { roleId: id, created };
}
