'use server';

import { revalidatePath } from 'next/cache';
import { requestMatchRecompute } from '@/modules/matching';
import { getPreferences } from '@/modules/profile';
import { confirmSpoken, dropSpoken, retrySpoken } from '@/modules/spoken';
import { asCandidate, type ActionResult } from './as-candidate';

/** What a person decides about their own spoken answers. The user comes from the session. */

export async function confirmSpokenAction(
  input: unknown,
): Promise<ActionResult<{ next: '/preferences' | '/profile' }>> {
  return asCandidate('spoken.confirm_failed', async (user) => {
    await confirmSpoken(user.id, input);
    const preferences = await getPreferences(user.id);
    await requestMatchRecompute(user.id);
    revalidatePath('/', 'layout');
    return { next: preferences.isSaved ? ('/profile' as const) : ('/preferences' as const) };
  });
}

export async function dropSpokenAction(): Promise<ActionResult> {
  return asCandidate('spoken.drop_failed', async (user) => {
    await dropSpoken(user.id);
    revalidatePath('/', 'layout');
    return {};
  });
}

export async function retrySpokenAction(): Promise<ActionResult> {
  return asCandidate('spoken.retry_failed', async (user) => {
    await retrySpoken(user.id);
    revalidatePath('/onboarding/tell');
    return {};
  });
}
