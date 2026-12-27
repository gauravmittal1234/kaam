import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import {
  loadCompanyStanding,
  lockCompanyStanding,
  type CompanyStanding,
} from '@/modules/companies';
import { VERIFY_FIRST, type HiringActor } from './access';
import { lockUser } from './queries';

/**
 * What a company's standing with Rolish lets its hiring team do. The work-email check says who
 * someone is; this says whether their company may see and write to applicants at all.
 */

/** Neutral on purpose: it says neither who looked nor why. */
export const COMPANY_ON_HOLD =
  'Your company is on hold while Rolish checks its details. You can’t do this for now.';
const COMPANY_DECLINED = 'Rolish has not accepted your company. You can’t do this.';
const REVIEW_FIRST = 'Rolish has to review your company before you can do this.';

/** For reads. On hold is refused; not reviewed yet means there is nothing to show. */
export async function mayReadApplicants(actor: HiringActor): Promise<boolean> {
  const standing = await loadCompanyStanding(actor.companyId);
  if (standing) assertNotOnHold(standing);
  return standing?.isReviewed === true;
}

/**
 * For changes: the caller was checked when the request began, so ask again inside the change.
 * They still act for the company, and no hold can start until the change has ended.
 */
export async function lockActorCompany(tx: DbOrTx, actor: HiringActor): Promise<CompanyStanding> {
  const person = await lockUser(tx, actor.userId);
  if (
    person?.kind !== 'hiring' ||
    !person.isWorkEmailVerified ||
    person.companyId !== actor.companyId
  ) {
    throw errors.forbidden(VERIFY_FIRST);
  }
  const standing = await lockCompanyStanding(tx, actor.companyId);
  if (!standing) throw errors.forbidden(VERIFY_FIRST);
  return standing;
}

export function assertNotOnHold(standing: CompanyStanding): void {
  if (standing.isDeclined) throw errors.forbidden(COMPANY_DECLINED);
  if (standing.isOnHold) throw errors.forbidden(COMPANY_ON_HOLD);
}

/** Only a reviewed company may see, write to or arrange anything with an applicant. */
export function assertMayHandleApplicants(standing: CompanyStanding): void {
  assertNotOnHold(standing);
  if (!standing.isReviewed) throw errors.forbidden(REVIEW_FIRST);
}
