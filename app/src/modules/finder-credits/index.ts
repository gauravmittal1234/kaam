import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { finderCredits } from '@/lib/db/schema';
import { indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';

/**
 * The paid credits of the email finder: everybody's searches together, against one limit a
 * month (in India). Credits are taken before a search and what was not used is given back
 * after it, so searches made at the same moment cannot pass the limit between them.
 */

export interface CreditHold {
  /** Say what was really used. Without this the whole hold counts as used. Never fails. */
  settle(used: number): Promise<void>;
}

export interface CreditMeter {
  /** Null: there is not that much left this month. */
  reserve(credits: number): Promise<CreditHold | null>;
}

const monthOf = (at: Date) => `${indiaDate(at).slice(0, 7)}-01`;

export class MonthlyCredits implements CreditMeter {
  constructor(
    private readonly perMonth: number,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async reserve(credits: number): Promise<CreditHold | null> {
    const month = monthOf(this.clock());
    const db = getDb();
    await db.insert(finderCredits).values({ month }).onConflictDoNothing();
    // One statement: the row is locked while the limit is compared.
    const taken = await db
      .update(finderCredits)
      .set({
        creditsUsed: sql`${finderCredits.creditsUsed} + ${credits}`,
        requests: sql`${finderCredits.requests} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(finderCredits.month, month),
          sql`${finderCredits.creditsUsed} + ${credits} <= ${this.perMonth}`,
        ),
      )
      .returning({ id: finderCredits.id });
    if (taken.length === 0) {
      getLogger().warn('finder.credits_used_up', { creditsPerMonth: this.perMonth });
      return null;
    }
    return { settle: (used) => settle(month, used - credits) };
  }
}

async function settle(month: string, difference: number): Promise<void> {
  if (difference === 0) return;
  try {
    await getDb()
      .update(finderCredits)
      .set({
        creditsUsed: sql`greatest(0, ${finderCredits.creditsUsed} + ${difference})`,
        updatedAt: new Date(),
      })
      .where(eq(finderCredits.month, month));
  } catch (error) {
    // The hold stays: we may search less than we could, never more.
    getLogger().error('finder.credits_not_settled', { err: error });
  }
}

/** What is left of this month's credits. */
export async function creditsLeft(perMonth: number, now = new Date()): Promise<number> {
  const [row] = await getDb()
    .select({ used: finderCredits.creditsUsed })
    .from(finderCredits)
    .where(eq(finderCredits.month, monthOf(now)))
    .limit(1);
  return Math.max(0, perMonth - (row?.used ?? 0));
}
