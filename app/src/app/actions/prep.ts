'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { deletePrep, getOwnPrepBrief, refreshPrep, startPrep } from '@/modules/prep';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for interview preparation. The session says whose it is; an id from the
 * browser only picks one of theirs. Anyone else's and a missing one get the same answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That preparation was not found.');
  return id.data;
}

export async function startPrepAction(input: unknown): Promise<ActionResult<{ prepId: number }>> {
  return asCandidate('prep.start_failed', async (user) => {
    const { prepId } = await startPrep(user.id, input);
    revalidatePath('/prep', 'layout');
    return { prepId };
  });
}

/** The brief for the caller's own AI, to read the answer in that chat. */
export async function prepBriefAction(input: unknown): Promise<ActionResult<{ text: string }>> {
  return asCandidate('prep.brief_failed', async (user) => ({
    text: await getOwnPrepBrief(user.id, input),
  }));
}

export async function refreshPrepAction(prepId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('prep.refresh_failed', async (user) => {
    await refreshPrep(user.id, idOf(prepId), input);
    revalidatePath('/prep', 'layout');
    return {};
  });
}

export async function deletePrepAction(prepId: unknown): Promise<ActionResult> {
  return asCandidate('prep.delete_failed', async (user) => {
    await deletePrep(user.id, idOf(prepId));
    revalidatePath('/prep', 'layout');
    return {};
  });
}
