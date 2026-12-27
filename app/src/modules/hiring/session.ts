import { redirect } from 'next/navigation';
import { getCurrentUser, requirePageUser } from '@/lib/auth';
import type { User } from '@/lib/db/schema';
import { loadCompanyStanding } from '@/modules/companies';
import { assertVerifiedHiring, type HiringActor } from './access';

/** Request-scoped forms of the hiring guard. The user always comes from the session. */

export const VERIFY_PATH = '/hiring/verify';

/**
 * For server actions and route handlers: the caller as a verified hiring user, or an
 * AppError (401 signed out; 403 candidate, unverified, or another company's id).
 */
export async function requireVerifiedHiring(companyId?: number): Promise<HiringActor> {
  return assertVerifiedHiring(await getCurrentUser(), companyId);
}

const isOnHold = async (actor: HiringActor): Promise<boolean> =>
  (await loadCompanyStanding(actor.companyId))?.isOnHold ?? false;

/**
 * For pages: signed out goes to sign-in, a candidate to their home, an unverified user to the
 * check. When `isOnHold`, show `CompanyOnHold` and load nothing else.
 */
export async function requireVerifiedHiringPage(): Promise<{
  user: User;
  actor: HiringActor;
  isOnHold: boolean;
}> {
  const user = await requirePageUser('hiring');
  if (!user.isWorkEmailVerified || user.companyId === null) redirect(VERIFY_PATH);
  const actor = assertVerifiedHiring(user);
  return { user, actor, isOnHold: await isOnHold(actor) };
}

/**
 * For hiring pages that explain themselves to an unverified user instead of redirecting:
 * `actor` is null until the work email is checked. When `isOnHold`, as above.
 */
export async function getHiringPageActor(): Promise<{
  user: User;
  actor: HiringActor | null;
  isOnHold: boolean;
}> {
  const user = await requirePageUser('hiring');
  if (!user.isWorkEmailVerified || user.companyId === null) {
    return { user, actor: null, isOnHold: false };
  }
  const actor = assertVerifiedHiring(user);
  return { user, actor, isOnHold: await isOnHold(actor) };
}
