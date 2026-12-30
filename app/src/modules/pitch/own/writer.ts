import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { eq, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { inTransaction } from '../queries';
import { writerChoices, WRITERS, type Writer } from '../schema';

/** Who writes a person's drafts: Rolish with its own AI, or theirs. */

/**
 * The one rule for plans: a draft by the person's own AI costs Rolish no AI, so it is never
 * counted against the drafts of a plan. The limits for 24 hours stay. A proposal for the founder
 * to confirm before plans open: docs/plans/own-ai.md.
 */
export const countsAgainstPlan = (writer: Writer): boolean => writer === 'rolish';

export async function getWriterChoice(userId: number): Promise<Writer> {
  const [row] = await getDb()
    .select({ writer: writerChoices.writer })
    .from(writerChoices)
    .where(eq(writerChoices.userId, userId))
    .limit(1);
  return row?.writer ?? 'rolish';
}

/** For a list of work that comes due by itself: only of people whose drafts Rolish writes. */
export const rolishWritesFor = (userId: AnyColumn): SQL => sql`NOT EXISTS (
  SELECT 1 FROM writer_choices WHERE writer_choices.user_id = ${userId}
    AND writer_choices.writer = 'own_ai'
)`;

export async function setWriterChoice(userId: number, input: unknown): Promise<Writer> {
  const writer = z.enum(WRITERS).safeParse(input);
  if (!writer.success) throw errors.validation('Choose Rolish or your own AI.');
  const now = new Date();
  await inTransaction(async (tx) => {
    await tx
      .insert(writerChoices)
      .values({ userId, writer: writer.data, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: writerChoices.userId,
        set: { writer: writer.data, updatedAt: now },
      });
    await recordAudit(
      {
        actorUserId: userId,
        action: 'pitch.writer_chosen',
        subjectType: 'user',
        subjectId: userId,
      },
      tx,
    );
  });
  return writer.data;
}
