'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { sharedFactsSchema } from '@/lib/shared-facts';
import {
  applyThroughRolish,
  dismissHiringAnswer,
  markStageSeen,
  markThreadSeen,
  sendCandidateMessage,
} from '@/modules/hiring';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for a candidate's own applications on Rolish. The session decides whose
 * records are touched; someone else's, a missing one and a malformed id get one answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);

function idOf(value: unknown, message: string): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}
/** Checked against the role's own questions where they are saved. */
const answersSchema = z
  .array(z.object({ questionId: idSchema, answer: z.string().max(4000) }))
  .max(20)
  .default([]);
const threadIdOf = (value: unknown) => idOf(value, 'That conversation was not found.');

function refresh(applicationId?: number): void {
  for (const path of ['/tracker', '/messages', '/home']) revalidatePath(path);
  if (applicationId) revalidatePath(`/messages/hiring/${applicationId}`);
}

/**
 * Apply through Rolish with one of the caller's pitches. `fingerprint` names the exact
 * content they were shown; if the pitch differs now, nothing is sent anywhere. `shared` is what
 * they ticked on the same screen, and `answers` what they answered there. Without it, nothing more
 * is shared.
 */
export async function applyThroughRolishAction(
  pitchId: unknown,
  fingerprint: unknown,
  shared?: unknown,
  answers?: unknown,
): Promise<ActionResult<{ applicationId: number }>> {
  return asCandidate('applications.apply_failed', async (user) => {
    const id = idOf(pitchId, 'That pitch was not found.');
    const mark = z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .safeParse(fingerprint);
    if (!mark.success) throw errors.validation('Read the pitch again, then apply.');
    const facts = sharedFactsSchema.optional().safeParse(shared);
    if (!facts.success) {
      throw errors.validation(facts.error.issues[0]?.message ?? 'Check what you share.');
    }
    const given = answersSchema.safeParse(answers);
    if (!given.success) throw errors.validation('Check your answers.');
    const { applicationId } = await applyThroughRolish(user.id, id, mark.data, {
      shared: facts.data,
      answers: given.data,
    });
    refresh();
    revalidatePath(`/apply/${id}`);
    revalidatePath(`/tracker/${id}`);
    return { applicationId };
  });
}

export async function sendApplicationMessageAction(
  applicationId: unknown,
  body: unknown,
): Promise<ActionResult> {
  return asCandidate('applications.message_failed', async (user) => {
    const id = threadIdOf(applicationId);
    await sendCandidateMessage(user.id, id, body);
    refresh(id);
    return {};
  });
}

/** The last message needs no answer: it leaves the list of what waits. */
export async function dismissHiringAnswerAction(applicationId: unknown): Promise<ActionResult> {
  return asCandidate('applications.dismiss_answer_failed', async (user) => {
    const id = threadIdOf(applicationId);
    await dismissHiringAnswer(user.id, id);
    refresh(id);
    return {};
  });
}

/** The candidate was shown the stage of this event: it is no longer news. */
export async function markStageSeenAction(
  applicationId: unknown,
  eventId: unknown,
): Promise<ActionResult> {
  return asCandidate('applications.stage_seen_failed', async (user) => {
    const message = 'That application was not found.';
    await markStageSeen(user.id, idOf(applicationId, message), idOf(eventId, message));
    refresh();
    return {};
  });
}

export async function markApplicationThreadSeenAction(
  applicationId: unknown,
): Promise<ActionResult> {
  return asCandidate('applications.seen_failed', async (user) => {
    const id = threadIdOf(applicationId);
    await markThreadSeen(user.id, id);
    refresh(id);
    return {};
  });
}
