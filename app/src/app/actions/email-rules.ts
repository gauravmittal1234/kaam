'use server';

import { revalidatePath } from 'next/cache';
import { addEmailRule, removeEmailRule, type EmailRule } from '@/modules/email-rules';
import { asCandidate, type ActionResult } from './as-candidate';

/** The signed-in candidate's own rules for their emails. */
export async function addEmailRuleAction(
  body: unknown,
): Promise<ActionResult<{ rules: EmailRule[] }>> {
  return asCandidate('email_rules.add_failed', async (user) => {
    const rules = await addEmailRule(user.id, body);
    revalidatePath('/preferences');
    return { rules };
  });
}

export async function removeEmailRuleAction(
  id: unknown,
): Promise<ActionResult<{ rules: EmailRule[] }>> {
  return asCandidate('email_rules.remove_failed', async (user) => {
    const rules = await removeEmailRule(user.id, id);
    revalidatePath('/preferences');
    return { rules };
  });
}
