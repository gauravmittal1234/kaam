'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { askForRefund, buyPass, type Buying } from '@/modules/plans';
import { asCandidate, type ActionResult } from './as-candidate';
import { asVerifiedHiring } from './as-hiring';

/**
 * Buying a pass and asking for the money back. The session says who is acting and for which
 * company; what is sold and for how much is read on the server.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That pass was not found.');
  return id.data;
}

export async function buyPassAction(
  input: unknown,
): Promise<ActionResult<Buying & { path: string }>> {
  return asCandidate('plans.buy_failed', async (user) => {
    const buying = await buyPass(user.id, { userId: user.id }, input);
    revalidatePath('/plans', 'layout');
    return { ...buying, path: `/plans/passes/${buying.passId}` };
  });
}

export async function buyTeamPassAction(
  input: unknown,
): Promise<ActionResult<Buying & { path: string }>> {
  return asVerifiedHiring('plans.buy_failed', async (actor) => {
    const buying = await buyPass(actor.userId, { companyId: actor.companyId }, input);
    revalidatePath('/hiring/plans', 'layout');
    return { ...buying, path: `/hiring/plans/passes/${buying.passId}` };
  });
}

export async function askRefundAction(passId: unknown): Promise<ActionResult> {
  return asCandidate('plans.refund_failed', async (user) => {
    await askForRefund({ userId: user.id }, idOf(passId));
    revalidatePath('/plans', 'layout');
    return {};
  });
}

export async function askTeamRefundAction(passId: unknown): Promise<ActionResult> {
  return asVerifiedHiring('plans.refund_failed', async (actor) => {
    await askForRefund({ companyId: actor.companyId }, idOf(passId));
    revalidatePath('/hiring/plans', 'layout');
    return {};
  });
}
