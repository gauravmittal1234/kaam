import type { HiringActor } from './access';
import { findApplicantsByName } from './application-queries';
import { findRolesByTitle } from './role-queries';
import { mayReadApplicants } from './standing';

/**
 * What the search in the bar finds for a hiring team: their own applicants by name, then their
 * own roles by title. Only the company of the caller is ever asked, and applicants only while
 * that company may read them.
 */

/** Of each kind. The search is for one person or role, not a list to read. */
const SHOWN = 6;
/** One letter finds half the list and helps nobody. */
const SHORTEST = 2;

export interface Found {
  applicants: { applicationId: number; name: string; roleTitle: string }[];
  roles: { roleId: number; title: string; isOpen: boolean }[];
}

/** Every typed word has to begin a word of the name, so “sam” finds Sample and not Hansamu. */
const partsOf = (typed: string) => typed.split(/\s+/).filter(Boolean).slice(0, 6);

export async function findForCompany(actor: HiringActor, typed: string): Promise<Found> {
  const words = partsOf(typed);
  if (words.join('').length < SHORTEST) return { applicants: [], roles: [] };
  const [applicants, roles] = await Promise.all([
    mayReadApplicants(actor).then((may) =>
      may ? findApplicantsByName(actor.companyId, words, SHOWN) : [],
    ),
    findRolesByTitle(actor.companyId, words, SHOWN),
  ]);
  return { applicants, roles };
}
