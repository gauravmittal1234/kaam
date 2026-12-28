'use server';

import { revalidatePath } from 'next/cache';
import { setPicksOn, type PicksChoice } from '@/modules/picks';
import { asCandidate, type ActionResult } from './as-candidate';

/** The signed-in candidate turns their own morning email on or off. */
export async function setPicksOnAction(isOn: unknown): Promise<ActionResult<PicksChoice>> {
  return asCandidate('picks.set_failed', async (user) => {
    const choice = await setPicksOn(user.id, isOn);
    revalidatePath('/matches');
    revalidatePath('/preferences');
    return choice;
  });
}
