'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { setMatchState, type MatchState } from '@/modules/matching';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for the candidate's own matches. The session decides whose matches are
 * touched; the role id from the browser only picks one of them.
 */

const roleIdSchema = z.number().int().positive().max(2_147_483_647);

/** Save ('saved'), dismiss ('dismissed') or put back ('new') one of the caller's matches. */
export async function setMatchStateAction(
  roleId: unknown,
  state: unknown,
): Promise<ActionResult<{ previous: MatchState }>> {
  return asCandidate('matches.set_state_failed', async (user) => {
    const id = roleIdSchema.safeParse(roleId);
    if (!id.success) throw errors.notFound('That role is not in your matches.');
    const result = await setMatchState(user.id, id.data, state);
    revalidatePath('/matches');
    revalidatePath('/home');
    return result;
  });
}
