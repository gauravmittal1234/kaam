import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { getConfig } from '@/lib/config';
import { getDb } from '@/lib/db';
import { errors } from '@/lib/errors';
import { eq, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { OwnAiRule } from '@/lib/own-ai-rule';
import type { Allowance } from '@/modules/plans';
import { inTransaction } from '../queries';
import { writerChoices, WRITERS, type Writer } from '../schema';

/** Who writes a person's drafts: Rolish with its own AI, or theirs. */

/**
 * The one rule for plans: does a pitch by this writer use up one of theirs? What Rolish writes
 * always does. A pitch by the person's own AI costs Rolish no AI, so OWN_AI_PITCHES_COUNT decides:
 * never, only without a pass, or always. The limits for 24 hours stay in each case. The founder has
 * yet to choose: docs/plans/own-ai.md. The words for it are below and in `plans/words.ts`.
 */
export function countsAgainstPlan(
  writer: Writer,
  { left, passes }: Allowance,
  rule: OwnAiRule = getConfig().ownAiPitchesCount,
): boolean {
  if (left === null) return false;
  if (writer === 'rolish' || rule === 'always') return true;
  return rule === 'without_pass' && passes.length === 0;
}

/** Can their own AI write one more pitch now? */
export const mayOwnAiStart = (allowance: Allowance): boolean =>
  allowance.isAllowed || !countsAgainstPlan('own_ai', allowance);

/** Under "My own AI", where who writes is chosen. Null: nothing is counted for this person. */
export function ownAiNote(allowance: Allowance): string | null {
  if (allowance.left === null) return null;
  const isByPass = getConfig().ownAiPitchesCount === 'without_pass';
  if (countsAgainstPlan('own_ai', allowance)) {
    return isByPass
      ? 'Uses one of your pitches. With a pass it does not.'
      : 'Uses one of your pitches, as when Rolish writes.';
  }
  return isByPass
    ? 'Does not use up your pitches while you have a pass.'
    : 'Does not use up your pitches.';
}

/** Once their pitches are used up: what their own AI can still do. */
export function ownAiAtLimit(allowance: Allowance): string {
  if (!countsAgainstPlan('own_ai', allowance)) {
    return 'Your own AI can still write this one: that is not counted.';
  }
  return getConfig().ownAiPitchesCount === 'without_pass'
    ? 'A new pitch by your own AI is counted too. With a pass it is not, and your own AI can go on.'
    : 'A new pitch by your own AI is counted too.';
}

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
