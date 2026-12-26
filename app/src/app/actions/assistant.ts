'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { approveRequest, denyRequest, removeConnection } from '@/modules/assistant';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Connecting and removing an AI assistant. The session says who is acting. The request an
 * app made is read again from the start here, so nothing the browser sends is trusted.
 */

const querySchema = z.string().min(1).max(8000);
const idSchema = z.number().int().positive().max(2_147_483_647);

function queryOf(value: unknown): string {
  const query = querySchema.safeParse(value);
  if (!query.success) throw errors.validation('The request from the app could not be read.');
  return query.data;
}

export async function approveConnectionAction(
  query: unknown,
  allowDrafts: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  return asCandidate('assistant.approve_failed', async (user) => {
    const drafts = z.boolean().safeParse(allowDrafts);
    if (!drafts.success) throw errors.validation('Choose what the app may do, then try again.');
    return approveRequest(user.id, queryOf(query), { allowDrafts: drafts.data });
  });
}

export async function denyConnectionAction(
  query: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  return asCandidate('assistant.deny_failed', (user) => denyRequest(user.id, queryOf(query)));
}

export async function removeConnectionAction(connectionId: unknown): Promise<ActionResult> {
  return asCandidate('assistant.remove_failed', async (user) => {
    const id = idSchema.safeParse(connectionId);
    if (!id.success) throw errors.notFound('That connection was not found.');
    await removeConnection(user.id, id.data);
    revalidatePath('/connect-ai');
    return {};
  });
}
