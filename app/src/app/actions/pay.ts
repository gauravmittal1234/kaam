'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { addPayNote, removePayNote } from '@/modules/pay';
import { asCandidate, type ActionResult } from './as-candidate';

/** Server actions for pay figures a candidate found. The session decides whose they are. */

const idSchema = z.number().int().positive().max(2_147_483_647);

export async function addPayNoteAction(
  roleId: unknown,
  input: unknown,
): Promise<ActionResult<{ noteId: number }>> {
  return asCandidate('pay.add_note_failed', async (user) => {
    const id = idSchema.safeParse(roleId);
    if (!id.success) throw errors.notFound('That role was not found.');
    const result = await addPayNote(user.id, id.data, input);
    revalidatePath('/matches', 'layout');
    return result;
  });
}

export async function removePayNoteAction(noteId: unknown): Promise<ActionResult> {
  return asCandidate('pay.remove_note_failed', async (user) => {
    const id = idSchema.safeParse(noteId);
    if (!id.success) throw errors.notFound('That figure was not found.');
    await removePayNote(user.id, id.data);
    revalidatePath('/matches', 'layout');
    return {};
  });
}
