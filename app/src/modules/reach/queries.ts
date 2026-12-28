import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { jobReadUsage } from './schema';
import { JOB_READS_PER_DAY } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Count one read before it is made. One person's reads take turns, so the limit holds. */
export async function claimJobRead(userId: number, now: Date): Promise<void> {
  const since = new Date(now.getTime() - DAY_MS);
  await getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`job-reads:${userId}`}, 0))`,
    );
    await tx
      .delete(jobReadUsage)
      .where(and(eq(jobReadUsage.userId, userId), lt(jobReadUsage.createdAt, since)));
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(jobReadUsage)
      .where(and(eq(jobReadUsage.userId, userId), gt(jobReadUsage.createdAt, since)));
    if ((row?.n ?? 0) >= JOB_READS_PER_DAY) {
      throw errors.rateLimited(
        `Rolish has read ${JOB_READS_PER_DAY} jobs for you in the last 24 hours, which is the limit. You can still fill in the details yourself.`,
      );
    }
    await tx.insert(jobReadUsage).values({ userId, createdAt: now });
  });
}
