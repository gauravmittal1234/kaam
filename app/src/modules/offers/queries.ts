import { and, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import { getDb, type DbOrTx } from '@/lib/db';
import { companies, pitches, roles, users } from '@/lib/db/schema';
import { indiaDate } from '@/lib/india-time';
import { COMPANY_MAY_ACT } from '@/modules/hiring';
import { offers } from './schema';
import type { Offer, OwnOffer, TeamOffer } from './types';

/**
 * Database access for offers. A read for the hiring side is always for one company and
 * only for offers made on Rolish; a read for a candidate is always for them.
 */

export type OfferRow = typeof offers.$inferSelect;
type Patch = Partial<typeof offers.$inferInsert>;

export const inTransaction = <T>(work: (tx: DbOrTx) => Promise<T>): Promise<T> =>
  getDb().transaction(work);

export async function lockKey(tx: DbOrTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/** The application an offer belongs to, if this side may touch it. Read before the application is locked. */
export async function loadApplicationIdOf(
  offerId: number,
  side: { companyId: number } | { candidateUserId: number },
): Promise<number | null> {
  const [row] = await getDb()
    .select({ applicationId: offers.applicationId })
    .from(offers)
    .where(
      and(
        eq(offers.id, offerId),
        eq(offers.source, 'rolish'),
        'companyId' in side
          ? eq(offers.companyId, side.companyId)
          : eq(offers.candidateUserId, side.candidateUserId),
      ),
    )
    .limit(1);
  return row?.applicationId ?? null;
}

/** One offer of an application the caller has locked. */
export async function lockOffer(
  tx: DbOrTx,
  applicationId: number,
  offerId: number,
): Promise<OfferRow | null> {
  const [row] = await tx
    .select()
    .from(offers)
    .where(and(eq(offers.id, offerId), eq(offers.applicationId, applicationId)))
    .limit(1)
    .for('update');
  return row ?? null;
}

/** The offer that is open or accepted, if any, and how many there have been. */
export async function loadStanding(tx: DbOrTx, applicationId: number) {
  const total = await tx.$count(offers, eq(offers.applicationId, applicationId));
  const [live] = await tx
    .select({ id: offers.id, status: offers.status })
    .from(offers)
    .where(
      and(eq(offers.applicationId, applicationId), inArray(offers.status, ['open', 'accepted'])),
    )
    .limit(1);
  return { total, live: live ?? null };
}

export async function countOutside(tx: DbOrTx, userId: number): Promise<number> {
  return tx.$count(
    offers,
    and(eq(offers.candidateUserId, userId), eq(offers.source, 'outside'), isNull(offers.deletedAt)),
  );
}

export async function insertOffer(tx: DbOrTx, values: typeof offers.$inferInsert): Promise<number> {
  const [row] = await tx.insert(offers).values(values).returning({ id: offers.id });
  return (row as { id: number }).id;
}

export async function updateOffer(tx: DbOrTx, id: number, patch: Patch, now: Date): Promise<void> {
  await tx
    .update(offers)
    .set({ ...patch, updatedAt: now })
    .where(eq(offers.id, id));
}

/** The application one they typed in belongs to now. Null: none, or it is not there. */
export async function loadOutsidePitchId(
  tx: DbOrTx,
  userId: number,
  id: number,
): Promise<number | null> {
  const [row] = await tx
    .select({ pitchId: offers.pitchId })
    .from(offers)
    .where(
      and(eq(offers.id, id), eq(offers.candidateUserId, userId), eq(offers.source, 'outside')),
    );
  return row?.pitchId ?? null;
}

/** A change to the candidate's own record of an outside offer. False when it is not theirs. */
export async function updateOutside(
  tx: DbOrTx,
  userId: number,
  id: number,
  patch: Patch,
  now: Date,
): Promise<boolean> {
  const rows = await tx
    .update(offers)
    .set({ ...patch, updatedAt: now })
    .where(
      and(
        eq(offers.id, id),
        eq(offers.candidateUserId, userId),
        eq(offers.source, 'outside'),
        isNull(offers.deletedAt),
      ),
    )
    .returning({ id: offers.id });
  return rows.length > 0;
}

/** The names on one of the candidate's own pitches. Null for anyone else's. */
export async function loadOwnPitch(tx: DbOrTx, userId: number, pitchId: number) {
  const [row] = await tx
    .select({ companyName: companies.name, roleTitle: roles.title })
    .from(pitches)
    .innerJoin(companies, eq(companies.id, pitches.companyId))
    .innerJoin(roles, eq(roles.id, pitches.roleId))
    .where(and(eq(pitches.id, pitchId), eq(pitches.userId, userId), isNull(pitches.deletedAt)))
    .limit(1);
  return row ?? null;
}

// --- reads ---------------------------------------------------------------------

const LISTED = 200;

const toOffer = (row: OfferRow, now: Date): Offer => ({
  id: row.id,
  source: row.source,
  status: row.status,
  applicationId: row.applicationId,
  companyName: row.companyName,
  roleTitle: row.roleTitle,
  engagement: row.engagement,
  currency: row.currency,
  fixedYearly: row.fixedYearly,
  variableYearly: row.variableYearly,
  joiningBonus: row.joiningBonus,
  esopText: row.esopText,
  rate: row.rate,
  ratePeriod: row.ratePeriod,
  lengthMonths: row.lengthMonths,
  startDate: row.startDate,
  answerBy: row.answerBy,
  note: row.note,
  createdAt: row.createdAt,
  answeredAt: row.answeredAt,
  isPastDue: row.status === 'open' && row.answerBy !== null && row.answerBy < indiaDate(now),
});

/** The live one first, then the newest. */
const ORDER = [sql`${offers.status} IN ('open', 'accepted') DESC`, desc(offers.id)];

export async function loadOwn(userId: number, now: Date, where?: SQL): Promise<OwnOffer[]> {
  const rows = await getDb()
    .select({ offer: offers, mayAct: COMPANY_MAY_ACT })
    .from(offers)
    .leftJoin(companies, eq(companies.id, offers.companyId))
    .where(and(eq(offers.candidateUserId, userId), isNull(offers.deletedAt), where))
    .orderBy(...ORDER)
    .limit(LISTED);
  return rows.map(({ offer, mayAct }) => ({
    ...toOffer(offer, now),
    companyId: offer.companyId,
    pitchId: offer.pitchId,
    isOnHold: !mayAct,
    isTeamTold: offer.teamToldAt !== null,
  }));
}
export const loadOwnOne = async (userId: number, offerId: number, now: Date) =>
  (await loadOwn(userId, now, eq(offers.id, offerId)))[0] ?? null;
export const loadOwnForPitch = (userId: number, pitchId: number, now: Date) =>
  loadOwn(userId, now, eq(offers.pitchId, pitchId));

export async function loadForApplication(
  companyId: number,
  applicationId: number,
  now: Date,
): Promise<TeamOffer[]> {
  const rows = await getDb()
    .select({ offer: offers, madeBy: users.displayName })
    .from(offers)
    .innerJoin(companies, eq(companies.id, offers.companyId))
    .leftJoin(users, eq(users.id, offers.madeByUserId))
    .where(
      and(
        eq(offers.companyId, companyId),
        COMPANY_MAY_ACT,
        eq(offers.applicationId, applicationId),
        eq(offers.source, 'rolish'),
      ),
    )
    .orderBy(...ORDER)
    .limit(LISTED);
  return rows.map((row) => ({ ...toOffer(row.offer, now), madeBy: row.madeBy }));
}
