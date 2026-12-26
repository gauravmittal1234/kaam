import { requireRole } from '@/lib/auth';
import type { User } from '@/lib/db/schema';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { requireVerifiedHiring, type HiringActor } from '@/modules/hiring';
import type { ActionResult } from './as-candidate';

async function run<T extends object>(
  event: string,
  work: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    return { ok: true, ...(await work()) };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal') getLogger().error(event, { err: error });
    return { ok: false, error: toPublicError(error).message };
  }
}

/** Run a server action as the signed-in hiring user, verified or not. Only for the account and the work-email check. */
export async function asHiringUser<T extends object>(
  event: string,
  work: (user: User) => Promise<T>,
): Promise<ActionResult<T>> {
  return run(event, async () => work(await requireRole('hiring')));
}

/**
 * Run a server action as a hiring user whose work email is checked. The company comes
 * from their account, never from the browser: the action can only reach that company.
 */
export async function asVerifiedHiring<T extends object>(
  event: string,
  work: (actor: HiringActor) => Promise<T>,
): Promise<ActionResult<T>> {
  return run(event, async () => work(await requireVerifiedHiring()));
}
