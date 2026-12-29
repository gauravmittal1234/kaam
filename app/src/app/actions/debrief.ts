'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { deleteDebrief, draftThanks, markPromise, saveDebrief } from '@/modules/debrief';
import { asCandidate, type ActionResult } from './as-candidate';

/** The candidate's own notes of an interview. The session says whose; an id only picks one. */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('Those notes were not found.');
  return id.data;
}
function refresh() {
  revalidatePath('/notetaker', 'layout');
  revalidatePath('/prep', 'layout');
  revalidatePath('/home');
}

export async function saveDebriefAction(
  id: unknown,
  input: unknown,
): Promise<ActionResult<{ id: number }>> {
  return asCandidate('debrief.save_failed', async (user) => {
    const saved = await saveDebrief(user.id, id === null ? null : idOf(id), input);
    refresh();
    return saved;
  });
}

export async function markPromiseAction(id: unknown, isDone: unknown): Promise<ActionResult> {
  return asCandidate('debrief.promise_failed', async (user) => {
    await markPromise(user.id, idOf(id), isDone === true);
    refresh();
    return {};
  });
}

export async function deleteDebriefAction(id: unknown): Promise<ActionResult> {
  return asCandidate('debrief.delete_failed', async (user) => {
    await deleteDebrief(user.id, idOf(id));
    refresh();
    return {};
  });
}

export async function draftThanksAction(
  id: unknown,
  text: unknown,
): Promise<ActionResult<{ pitchId: number }>> {
  return asCandidate('debrief.thanks_failed', async (user) => {
    const body = z.string().max(4000).safeParse(text);
    if (!body.success) throw errors.validation('Write a mail of up to 2,000 characters.');
    const drafted = await draftThanks(user.id, idOf(id), body.data);
    revalidatePath('/messages', 'layout');
    return drafted;
  });
}
