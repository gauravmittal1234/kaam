'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { joinOutsideInterview } from '@/modules/interviews';
import { joinOutsideOffer } from '@/modules/offers';
import { asCandidate, type ActionResult } from './as-candidate';

const id = z.number().int().positive().max(2_147_483_647);
const input = z.strictObject({
  pitchId: id,
  interviewIds: z.array(id).max(50),
  offerIds: z.array(id).max(50),
});

/**
 * What the candidate typed in on its own belongs to an application they already have here.
 * Everything typed is kept; only where it belongs changes. All of it is checked to be theirs.
 */
export async function joinApplicationAction(value: unknown): Promise<ActionResult> {
  return asCandidate('applications.join_failed', async (user) => {
    const parsed = input.safeParse(value);
    if (!parsed.success) throw errors.notFound('That was not found.');
    const { pitchId, interviewIds, offerIds } = parsed.data;
    for (const each of interviewIds) await joinOutsideInterview(user.id, each, pitchId);
    for (const each of offerIds) await joinOutsideOffer(user.id, each, pitchId);
    revalidatePath('/tracker', 'layout');
    revalidatePath('/offers', 'layout');
    return {};
  });
}
