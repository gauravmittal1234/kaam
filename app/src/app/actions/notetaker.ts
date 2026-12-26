'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  createPairingCode,
  deleteNotes,
  draftThankYou,
  removeBrowser,
  retrySummary,
} from '@/modules/notetaker';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for interview notes. The session says who is acting; the module checks
 * that the record is theirs. Someone else's, a missing one and a malformed id get one answer.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('Those notes were not found.');
  return id.data;
}
const refresh = () => revalidatePath('/notetaker', 'layout');

/** Show a new code. It is returned once and kept nowhere in a readable form. */
export async function createPairingCodeAction(): Promise<
  ActionResult<{ code: string; expiresAt: string }>
> {
  return asCandidate('notetaker.code_failed', async (user) => {
    const { code, expiresAt } = await createPairingCode(user.id);
    return { code, expiresAt: expiresAt.toISOString() };
  });
}

export async function removeBrowserAction(browserId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.remove_browser_failed', async (user) => {
    await removeBrowser(user.id, idOf(browserId));
    refresh();
    return {};
  });
}

export async function deleteNotesAction(sessionId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.delete_failed', async (user) => {
    await deleteNotes(user.id, idOf(sessionId));
    return {};
  });
}

export async function retrySummaryAction(sessionId: unknown): Promise<ActionResult> {
  return asCandidate('notetaker.retry_failed', async (user) => {
    await retrySummary(user.id, idOf(sessionId));
    refresh();
    return {};
  });
}

export async function draftThankYouAction(
  sessionId: unknown,
  text: unknown,
): Promise<ActionResult<{ pitchId: number }>> {
  return asCandidate('notetaker.thank_you_failed', async (user) => {
    const body = z.string().max(4000).safeParse(text);
    if (!body.success) throw errors.validation('Write a note of up to 2,000 characters.');
    const { pitchId } = await draftThankYou(user.id, idOf(sessionId), body.data);
    revalidatePath('/messages', 'layout');
    return { pitchId };
  });
}
