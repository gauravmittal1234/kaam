import type { Sql } from '@/lib/db/tx';
import { builderOn, first, lockKey } from '@/lib/db/tx';
import { arePlansOn, loadIsUnlimited, ownerKey } from './allowance';
import type { FeatureKey } from './plans';

/**
 * Something given on top of what is free: a total to use at any time. Who earns one is for the
 * module that gives it to decide; here it is only kept and, in `takeOne`, used.
 */
export type GiftReason = 'was_invited' | 'friend_pitched';

/**
 * Give it, once for each reason and reference. False when it was not given: plans are not open or
 * the person has no monthly limit (then it would add nothing), it was given already, or `mostSince`
 * is reached. Call it inside a transaction.
 */
export async function giveGift(
  tx: Sql,
  gift: {
    userId: number;
    feature: FeatureKey;
    amount: number;
    reason: GiftReason;
    reference: string;
    now: Date;
    /** At most this many for the reason since that moment. */
    mostSince?: { most: number; since: Date };
  },
): Promise<boolean> {
  const { userId, feature, amount, reason, reference, now, mostSince } = gift;
  if (!arePlansOn(now)) return false;
  // The same lock as `takeOne`: two gifts at once cannot both be the last one allowed.
  await lockKey(tx, ownerKey({ userId }));
  if (await loadIsUnlimited(builderOn(tx), { userId }, feature, now)) return false;
  const person = first(
    await tx.query<{ n: number }>(
      `SELECT (SELECT count(*)::int FROM plan_gifts g
         WHERE g.user_id = u.id AND g.reason = $2 AND g.given_at >= $3) AS n
       FROM users u WHERE u.id = $1 AND u.deleted_at IS NULL`,
      [userId, reason, mostSince?.since ?? now],
    ),
  );
  if (!person || (mostSince && person.n >= mostSince.most)) return false;
  const { rowCount } = await tx.query(
    `INSERT INTO plan_gifts (user_id, feature, amount, reason, reference, given_at)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (user_id, reason, reference) DO NOTHING`,
    [userId, feature, amount, reason, reference, now],
  );
  return (rowCount ?? 0) > 0;
}
