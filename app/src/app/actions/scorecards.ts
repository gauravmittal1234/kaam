'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { saveScorecard, setRoleCriteria } from '@/modules/hiring';
import type { ActionResult } from './as-candidate';
import { asVerifiedHiring } from './as-hiring';

/** What a team looks for in a role, and each person's own card. The company is the session's. */
const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown, message: string): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound(message);
  return id.data;
}

export async function setRoleCriteriaAction(
  roleId: unknown,
  criteria: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('hiring.criteria_failed', async (actor) => {
    const id = idOf(roleId, 'That role was not found.');
    await setRoleCriteria(actor, id, criteria);
    revalidatePath(`/hiring/roles/${id}`);
    return {};
  });
}

export async function saveScorecardAction(
  applicationId: unknown,
  scores: unknown,
  isDone: unknown,
): Promise<ActionResult> {
  return asVerifiedHiring('hiring.scorecard_failed', async (actor) => {
    const id = idOf(applicationId, 'That application was not found.');
    await saveScorecard(actor, id, scores, { isDone: isDone === true });
    revalidatePath(`/hiring/applications/${id}`);
    return {};
  });
}
