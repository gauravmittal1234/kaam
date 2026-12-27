'use server';

import { revalidatePath } from 'next/cache';
import { saveFunnelGoals } from '@/modules/funnel';
import { asCandidate, type ActionResult } from './as-candidate';

/** Keep the caller's role type or weekly goal. The session decides whose they are. */
export async function saveFunnelGoalsAction(input: unknown): Promise<ActionResult> {
  return asCandidate('funnel.save_goals_failed', async (user) => {
    await saveFunnelGoals(user.id, input);
    revalidatePath('/home');
    revalidatePath('/progress');
    return {};
  });
}
