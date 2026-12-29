'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { saveDoor, shortenDoors } from '@/modules/doors';
import type { TextDoor } from '@/modules/doors/types';
import { asCandidate, type ActionResult } from './as-candidate';

/** The pitch in other shapes. The session says whose it is; an id only picks one of theirs. */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That pitch was not found.');
  return id.data;
}

export async function saveDoorAction(
  pitchId: unknown,
  door: unknown,
  body: unknown,
): Promise<ActionResult> {
  return asCandidate('doors.save_failed', async (user) => {
    await saveDoor(user.id, idOf(pitchId), typeof door === 'string' ? door : '', body);
    return {};
  });
}

export async function shortenDoorsAction(
  pitchId: unknown,
): Promise<ActionResult<{ changed: TextDoor[] }>> {
  return asCandidate('doors.shorten_failed', async (user) => {
    const id = idOf(pitchId);
    const done = await shortenDoors(user.id, id);
    revalidatePath(`/pitches/${id}/anywhere`);
    return done;
  });
}
