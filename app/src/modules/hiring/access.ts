import type { User } from '@/lib/db/schema';
import { errors } from '@/lib/errors';

/**
 * The one check behind every hiring-side read and write of company data.
 *
 * Signing in as a hiring user proves nothing about an employer: anyone can pick
 * "Hiring" at sign-in. Acting for a company needs a current work-email check for that
 * company. Every hiring service takes a `HiringActor`, which only this function makes,
 * and scopes every query to `actor.companyId`. A company id from the browser is never
 * trusted on its own: pass it here and it must be the caller's own company.
 */

declare const verified: unique symbol;

/** A hiring user whose work email is checked for `companyId`. Made only by the guard. */
export interface HiringActor {
  readonly userId: number;
  readonly companyId: number;
  readonly [verified]?: true;
}

export const VERIFY_FIRST =
  'Verify your work email first. Until then you cannot act for a company.';

export function assertVerifiedHiring(user: User | null, companyId?: number): HiringActor {
  if (!user || user.deletedAt) throw errors.unauthenticated();
  if (user.kind !== 'hiring') throw errors.forbidden();
  if (!user.isWorkEmailVerified || user.companyId === null) throw errors.forbidden(VERIFY_FIRST);
  if (companyId !== undefined && companyId !== user.companyId) throw errors.forbidden();
  return { userId: user.id, companyId: user.companyId };
}
