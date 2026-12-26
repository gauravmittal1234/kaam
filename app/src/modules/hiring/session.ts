import { redirect } from 'next/navigation';
import { getCurrentUser, requirePageUser } from '@/lib/auth';
import type { User } from '@/lib/db/schema';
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

/** For pages: signed out goes to sign-in, a candidate to their home, an unverified user to the check. */
export async function requireVerifiedHiringPage(): Promise<{ user: User; actor: HiringActor }> {
  const user = await requirePageUser('hiring');
  if (!user.isWorkEmailVerified || user.companyId === null) redirect(VERIFY_PATH);
  return { user, actor: assertVerifiedHiring(user) };
}

/**
 * For hiring pages that explain themselves to an unverified user instead of redirecting:
 * `actor` is null until the work email is checked.
 */
export async function getHiringPageActor(): Promise<{ user: User; actor: HiringActor | null }> {
  const user = await requirePageUser('hiring');
  const verified = user.isWorkEmailVerified && user.companyId !== null;
  return { user, actor: verified ? assertVerifiedHiring(user) : null };
}
