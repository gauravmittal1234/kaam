'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { draftCounter, saveCounter, sendCounter } from '@/modules/negotiation';
import { asCandidate, type ActionResult } from './as-candidate';

/** Server actions for answering an offer. The candidate only; the module checks the offer is theirs. */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That offer was not found.');
  return id.data;
}

export async function draftCounterAction(offerId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('offers.counter_failed', async (user) => {
    await draftCounter(user.id, idOf(offerId), input);
    revalidatePath('/offers', 'layout');
    return {};
  });
}

export async function saveCounterAction(offerId: unknown, body: unknown): Promise<ActionResult> {
  return asCandidate('offers.counter_save_failed', async (user) => {
    await saveCounter(user.id, idOf(offerId), body);
    revalidatePath('/offers', 'layout');
    return {};
  });
}

export async function sendCounterAction(offerId: unknown, body: unknown): Promise<ActionResult> {
  return asCandidate('offers.counter_send_failed', async (user) => {
    await sendCounter(user.id, idOf(offerId), body);
    revalidatePath('/offers', 'layout');
    revalidatePath('/messages', 'layout');
    return {};
  });
}
