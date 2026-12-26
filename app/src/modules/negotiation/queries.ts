import { and, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { pitches } from '@/lib/db/schema';
import { offerCounters } from './schema';

/** Database access for counters. Every query is for one candidate's own rows. */

export const inTransaction = <T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> =>
  getDb().transaction(work);

/** One person's drafting, saving and sending take turns. */
export async function lockCounters(tx: DbOrTx, userId: number): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`offer-counters:${userId}`}, 0))`,
  );
}

export async function loadRoleOfPitch(userId: number, pitchId: number): Promise<number | null> {
  const [row] = await getDb()
    .select({ roleId: pitches.roleId })
    .from(pitches)
    .where(and(eq(pitches.id, pitchId), eq(pitches.userId, userId), isNull(pitches.deletedAt)))
    .limit(1);
  return row?.roleId ?? null;
}

export async function loadCounter(userId: number, offerId: number, tx: DbOrTx = getDb()) {
  const [row] = await tx
    .select()
    .from(offerCounters)
    .where(
      and(
        eq(offerCounters.userId, userId),
        eq(offerCounters.offerId, offerId),
        ne(offerCounters.body, ''),
      ),
    )
    .orderBy(desc(offerCounters.id))
    .limit(1);
  return row ?? null;
}

export const countDraftsSince = (tx: DbOrTx, userId: number, since: Date): Promise<number> =>
  tx.$count(
    offerCounters,
    and(
      eq(offerCounters.userId, userId),
      eq(offerCounters.isAiDraft, true),
      gt(offerCounters.createdAt, since),
    ),
  );

export async function insertCounter(
  tx: DbOrTx,
  values: typeof offerCounters.$inferInsert,
): Promise<number> {
  const [row] = await tx.insert(offerCounters).values(values).returning({ id: offerCounters.id });
  return (row as { id: number }).id;
}

export async function updateCounter(
  tx: DbOrTx,
  id: number,
  patch: Partial<typeof offerCounters.$inferInsert>,
  now: Date,
): Promise<void> {
  await tx
    .update(offerCounters)
    .set({ ...patch, updatedAt: now })
    .where(eq(offerCounters.id, id));
}
