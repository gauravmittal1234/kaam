'use server';

import { revalidatePath } from 'next/cache';
import { errors } from '@/lib/errors';
import { clearReminder, setReminder } from '@/modules/reminders';
import { asCandidate, type ActionResult } from './as-candidate';

/** Reminders on the signed-in candidate's own applications. */
const idOf = (value: unknown): number => {
  if (!Number.isSafeInteger(value) || Number(value) < 1 || Number(value) > 2_147_483_647)
    throw errors.notFound('That application was not found.');
  return Number(value);
};

const refresh = () => revalidatePath('/', 'layout');

export async function setReminderAction(pitchId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('reminders.set_failed', async (user) => {
    await setReminder(user.id, idOf(pitchId), input);
    refresh();
    return {};
  });
}

export async function clearReminderAction(pitchId: unknown): Promise<ActionResult> {
  return asCandidate('reminders.clear_failed', async (user) => {
    await clearReminder(user.id, idOf(pitchId));
    refresh();
    return {};
  });
}
