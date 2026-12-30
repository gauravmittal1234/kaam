'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getCurrentUser, setUpgradeClosed } from '@/lib/auth';
import { errors } from '@/lib/errors';
import {
  acceptFounding,
  addWish,
  askForRefund,
  buyPass,
  setFoundingNaming,
  type Buying,
} from '@/modules/plans';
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

/** Payments are not open: write down which pass they would buy, to tell them when they are. */
export async function wishPassAction(plan: unknown): Promise<ActionResult> {
  return asCandidate('plans.wish_failed', async (user) => {
    await addWish(user.id, { userId: user.id }, plan);
    revalidatePath('/plans', 'layout');
    return {};
  });
}

export async function wishTeamPassAction(plan: unknown): Promise<ActionResult> {
  return asVerifiedHiring('plans.wish_failed', async (actor) => {
    await addWish(actor.userId, { companyId: actor.companyId }, plan);
    revalidatePath('/hiring/plans', 'layout');
    return {};
  });
}

/** The bar about passes stays away from this browser for two weeks. */
export async function closeUpgradeBarAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) await setUpgradeClosed(user.id);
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

/** Take a founding place for the company. The name is a yes only when it is exactly that. */
export async function acceptFoundingAction(mayBeNamed: unknown): Promise<ActionResult> {
  return asVerifiedHiring('plans.founding_failed', async ({ userId, companyId }) => {
    await acceptFounding({ userId, companyId }, { mayBeNamed: mayBeNamed === true });
    revalidatePath('/hiring', 'layout');
    return {};
  });
}

export async function setFoundingNamingAction(mayBeNamed: unknown): Promise<ActionResult> {
  return asVerifiedHiring('plans.founding_naming_failed', async ({ userId, companyId }) => {
    await setFoundingNaming({ userId, companyId }, mayBeNamed === true);
    revalidatePath('/hiring/plans', 'layout');
    return {};
  });
}
