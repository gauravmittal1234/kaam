import type { HiringActor } from './access';
import { findApplicantsByWords } from './application-queries';
import { backgroundOf, backgroundParts } from './background';
import { findRolesByTitle } from './role-queries';
import { mayReadApplicants } from './standing';

/**
 * What the search in the bar finds for a hiring team: their own applicants by name or by the job they
 * hold, then their own roles by title. Only the company of the caller is ever asked, and applicants only while
 * that company may read them.
 */

/** Of each kind. The search is for one person or role, not a list to read. */
const SHOWN = 6;
/** Read to find those: a word elsewhere in a resume is no match. */
const LOOKED_AT = 60;
/** One letter finds half the list and helps nobody. */
const SHORTEST = 2;

export interface Found {
  /** `job`: what they do and where, when that is how they were found. */
  applicants: { applicationId: number; name: string; roleTitle: string; job: string | null }[];
  roles: { roleId: number; title: string; isOpen: boolean }[];
}

/** Every typed word has to begin a word of the name, so “sam” finds Sample and not Hansamu. */
const partsOf = (typed: string) => typed.split(/\s+/).filter(Boolean).slice(0, 6);

const hasWord = (text: string, part: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}.&+#'’-]+/u)
    .some((word) => word.startsWith(part.toLowerCase()));

async function findApplicants(companyId: number, words: string[]): Promise<Found['applicants']> {
  const rows = await findApplicantsByWords(companyId, words, LOOKED_AT);
  return rows
    .flatMap(({ resumeOutline, ...row }) => {
      const { job } = backgroundParts(backgroundOf(resumeOutline));
      const isNamed = (word: string) => hasWord(row.name, word);
      if (words.every(isNamed)) return [{ ...row, job: null }];
      return words.every((word) => isNamed(word) || (job !== null && hasWord(job, word)))
        ? [{ ...row, job }]
        : [];
    })
    .slice(0, SHOWN);
}

export async function findForCompany(actor: HiringActor, typed: string): Promise<Found> {
  const words = partsOf(typed);
  if (words.join('').length < SHORTEST) return { applicants: [], roles: [] };
  const [applicants, roles] = await Promise.all([
    mayReadApplicants(actor).then((may) => (may ? findApplicants(actor.companyId, words) : [])),
    findRolesByTitle(actor.companyId, words, SHOWN),
  ]);
  return { applicants, roles };
}
