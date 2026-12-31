import { eq } from 'drizzle-orm';
import { integer, pgTable, timestamp } from 'drizzle-orm/pg-core';
import { getDb, type DbOrTx } from '@/lib/db';
import type { OwnPay } from './types';

/**
 * PRIVATE: the candidate's minimum and current pay.
 *
 * Product rule: minimum pay is never shown to hiring teams and never leaves the server
 * in any hiring-side response. To make that hard to break by accident:
 *  - the figures live in their own table, so no query over profiles or preferences
 *    can select them;
 *  - the table object below is not exported, here or from the shared schema;
 *  - this is the only file that names the table (pinned by preferences.test.ts);
 *  - the only way in or out is the functions below, all keyed by the owner's id.
 *
 * Call `getOwnPay` only to serve the candidate themself (their preferences screen,
 * filtering their own matches, advice shown to them). Never pass its result to
 * anything rendered for, sent to, or logged about a hiring team.
 */

const candidatePrivatePay = pgTable('candidate_private_pay', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity({ startWith: 100 }),
  userId: integer('user_id').notNull(),
  minimumPayInr: integer('minimum_pay_inr'),
  currentPayInr: integer('current_pay_inr'),
  /** What they tell a form they expect: theirs to give out, unlike the minimum. */
  expectedPayInr: integer('expected_pay_inr'),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
});

/** The candidate's own pay figures, in whole rupees a year. For the candidate only. */
export async function getOwnPay(userId: number): Promise<OwnPay> {
  const [row] = await getDb()
    .select({
      minimumPayInr: candidatePrivatePay.minimumPayInr,
      currentPayInr: candidatePrivatePay.currentPayInr,
    })
    .from(candidatePrivatePay)
    .where(eq(candidatePrivatePay.userId, userId))
    .limit(1);
  return row ?? { minimumPayInr: null, currentPayInr: null };
}

export async function setOwnPay(userId: number, pay: OwnPay, tx: DbOrTx = getDb()): Promise<void> {
  const now = new Date();
  await tx
    .insert(candidatePrivatePay)
    .values({ userId, ...pay, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: candidatePrivatePay.userId,
      set: { ...pay, updatedAt: now },
    });
}

/** What the candidate wrote to answer "expected pay" with. For the candidate only. */
export async function getExpectedPay(userId: number): Promise<number | null> {
  const [row] = await getDb()
    .select({ expected: candidatePrivatePay.expectedPayInr })
    .from(candidatePrivatePay)
    .where(eq(candidatePrivatePay.userId, userId))
    .limit(1);
  return row?.expected ?? null;
}

/** The two figures a form asks for. The minimum is neither read nor changed. */
export async function setFormPay(
  userId: number,
  pay: { currentPayInr: number | null; expectedPayInr: number | null },
  tx: DbOrTx = getDb(),
): Promise<void> {
  const now = new Date();
  await tx
    .insert(candidatePrivatePay)
    .values({ userId, ...pay, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: candidatePrivatePay.userId,
      set: { ...pay, updatedAt: now },
    });
}

/** Whether they said the least they would accept. Never the figure. For the candidate only. */
export async function hasOwnMinimum(userId: number): Promise<boolean> {
  return (await getOwnPay(userId)).minimumPayInr !== null;
}

/** Remove the figures. For account deletion. */
export async function erasePay(userId: number, tx: DbOrTx = getDb()): Promise<void> {
  await tx.delete(candidatePrivatePay).where(eq(candidatePrivatePay.userId, userId));
}

/**
 * Where a year's fixed pay stands against the candidate's own minimum. The figure itself
 * does not leave this file. Null when they set no minimum. For the candidate only.
 */
export async function compareWithOwnMinimum(
  userId: number,
  yearlyInr: number,
): Promise<'below' | 'meets' | 'above' | null> {
  const { minimumPayInr } = await getOwnPay(userId);
  if (minimumPayInr === null) return null;
  if (yearlyInr === minimumPayInr) return 'meets';
  return yearlyInr < minimumPayInr ? 'below' : 'above';
}
