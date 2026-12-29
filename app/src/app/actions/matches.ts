'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { FoundItem } from '@/components/shell/find-places';
import { errors } from '@/lib/errors';
import { findJobsByName, setMatchState, type MatchState } from '@/modules/matching';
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

/** The search in the bar: open jobs by title or company. What was typed is never logged. */
export async function findJobsAction(
  typed: unknown,
): Promise<ActionResult<{ found: FoundItem[] }>> {
  return asCandidate('matches.find_failed', async (user) => {
    const words = z.string().max(100).safeParse(typed);
    if (!words.success) throw errors.validation('Type a job or a company.');
    const jobs = await findJobsByName(user.id, words.data);
    return {
      found: jobs.map((job) => ({
        href: `/matches/${job.roleId}`,
        label: job.title,
        hint: job.companyName,
        icon: 'briefcase' as const,
      })),
    };
  });
}
