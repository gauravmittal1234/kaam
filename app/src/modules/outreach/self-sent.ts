import { z } from 'zod';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaDate, isDay, writeDay } from '@/lib/india-time';
import { mapAppliedPitches } from '@/modules/hiring';
import {
  clearSelfSent,
  recordSelfSent,
  retirePitch,
  SELF_SENT_LABEL,
  SELF_SENT_WAYS,
} from '@/modules/pitch';
import { inTransaction, insertEvent, isPitchInUse, lockStepMessage } from './queries';

/**
 * A pitch that goes out without Rolish: on the company's page, LinkedIn, WhatsApp or from
 * the candidate's own mail. Rolish keeps their word for it and nothing more. No message is
 * made, so there is nothing to follow up on, no page, and no thread to look for replies on.
 */

const inputSchema = z.object({
  via: z.enum(SELF_SENT_WAYS, { error: 'Choose how you sent it.' }),
  on: z.string().refine(isDay, 'Enter the day you sent it.'),
});

/** Never while an email of this pitch is on its way, or may have gone. */
async function assertNotSending(tx: DbOrTx, pitchId: number): Promise<void> {
  const first = await lockStepMessage(tx, pitchId, 0);
  if (first && ['queued', 'sending', 'sent'].includes(first.status)) {
    throw errors.conflict('Rolish is sending this pitch, or has sent it.');
  }
}

/** The candidate says they sent it. Needs nobody to write to, and claims nothing for Rolish. */
export async function markSelfSent(
  userId: number,
  pitchId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check what you entered.');
  }
  const { via, on } = parsed.data;
  if (on > indiaDate(now)) throw errors.validation('That day has not come yet. Check the date.');
  if ((await mapAppliedPitches(userId)).has(pitchId)) {
    throw errors.conflict('You already applied with this pitch through Rolish.');
  }
  await inTransaction(async (tx) => {
    await assertNotSending(tx, pitchId);
    await recordSelfSent(tx, userId, pitchId, { via, on });
    await insertEvent(tx, {
      pitchId,
      userId,
      kind: 'self_sent',
      detail: `${SELF_SENT_LABEL[via]}, ${writeDay(on)}. Added by you.`,
      occurredAt: now,
    });
  });
}

/** Take it back, while nothing has followed: no later stage, no interview and no offer. */
export async function undoSelfSent(
  userId: number,
  pitchId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    await clearSelfSent(tx, userId, pitchId);
    if (await isPitchInUse(tx, pitchId)) {
      throw errors.conflict(
        'There is an interview, an offer or notes on this application, so it stays marked as sent.',
      );
    }
    await insertEvent(tx, { pitchId, userId, kind: 'self_sent_undone', occurredAt: now });
  });
}

/** Throw away a pitch that never went to anyone. The same job can be pitched for again. */
export async function discardPitch(
  userId: number,
  pitchId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    await assertNotSending(tx, pitchId);
    await retirePitch(tx, userId, pitchId, now);
    if (await isPitchInUse(tx, pitchId)) {
      throw errors.conflict(
        'There is an application, an interview, an offer or notes on this pitch, so it is kept.',
      );
    }
  });
}
