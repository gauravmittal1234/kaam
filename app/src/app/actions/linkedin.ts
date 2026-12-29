'use server';

import { revalidatePath } from 'next/cache';
import { saveMakeoverChoices, writeMakeover, type Makeover } from '@/modules/resumes';
import { readAsks } from '../(candidate)/resume/linkedin/asks';
import { asCandidate, type ActionResult } from './as-candidate';

/** The LinkedIn page of the resume section. Nothing here connects to LinkedIn. */

export async function saveLinkedInAction(choices: unknown): Promise<ActionResult> {
  return asCandidate('linkedin.save_failed', async (user) => {
    await saveMakeoverChoices(user.id, choices);
    revalidatePath('/resume/linkedin');
    return {};
  });
}

export async function writeLinkedInAction(): Promise<ActionResult<{ makeover: Makeover }>> {
  return asCandidate('linkedin.write_failed', async (user) => {
    const makeover = await writeMakeover(user.id, await readAsks(user.id));
    revalidatePath('/resume/linkedin');
    return { makeover };
  });
}
