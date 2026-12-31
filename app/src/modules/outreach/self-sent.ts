import { z } from 'zod';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { indiaDate, isDay, writeDay } from '@/lib/india-time';
import { readInput } from '@/lib/typed-text';
import { mapAppliedPitches } from '@/modules/hiring';
import {
  clearApplied,
  clearSelfSent,
  recordApplied,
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
        'There is an interview or an offer on this application, so it stays marked as sent.',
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
    const { appliedPitchId } = await retirePitch(tx, userId, pitchId, now);
    if (await isPitchInUse(tx, pitchId)) {
      throw errors.conflict(
        'There is an application, an interview or an offer on this pitch, so it is kept.',
      );
    }
    if (appliedPitchId !== null) {
      await insertEvent(tx, {
        pitchId: appliedPitchId,
        userId,
        kind: 'self_sent',
        detail: 'You applied on another site. Added by you.',
        occurredAt: now,
      });
    }
  });
}

const appliedSchema = z.object({
  on: z.string().refine(isDay, 'Enter the day you applied.'),
  site: z.string().trim().max(60).nullable(),
});

/** Before anything is kept for it: is this a day and a place that can be? */
export function checkApplied(input: unknown, now: Date): { on: string; site: string | null } {
  const { on, site } = readInput(appliedSchema, input);
  if (on > indiaDate(now)) throw errors.validation('That day has not come yet. Check the date.');
  return { on, site: site || null };
}

/**
 * The candidate applied on another site: Naukri, a company's own page. The application is on the
 * tracker and in the funnel from now on, with or without a pitch. Rolish sent nothing.
 */
export async function markApplied(
  userId: number,
  role: { id: number; companyId: number },
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ pitchId: number }> {
  const { on, site } = checkApplied(input, now);
  return inTransaction(async (tx) => {
    const { pitchId, isFirst } = await recordApplied(tx, userId, role, { on, site });
    if (isFirst) {
      await insertEvent(tx, {
        pitchId,
        userId,
        kind: 'self_sent',
        detail: `Applied on ${site || 'another site'}, ${writeDay(on)}. Added by you.`,
        occurredAt: now,
      });
    }
    return { pitchId };
  });
}

/** They did not apply after all. Refused once an interview or an offer stands on it. */
export async function undoApplied(
  userId: number,
  pitchId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  await inTransaction(async (tx) => {
    const { isGone } = await clearApplied(tx, userId, pitchId);
    if (isGone && (await isPitchInUse(tx, pitchId))) {
      throw errors.conflict(
        'There is an interview or an offer on this application, so it stays marked as applied.',
      );
    }
    await insertEvent(tx, { pitchId, userId, kind: 'self_sent_undone', occurredAt: now });
  });
}
