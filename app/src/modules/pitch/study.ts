import type { RoleDetail } from '@/modules/roles';
import { parseStudy, printStudy, settle, type Study } from '@/modules/study';
import type { CheckedClaim } from './types';

/** What the case study takes from the pitch it belongs to: whom it is for, and its sources. */

type Named = Pick<RoleDetail, 'companyName' | 'title' | 'isDirect'>;

/** The line under the title. With no posting it names the company alone: there is no role. */
export const madeForLine = (role: Named): string =>
  [role.companyName, ...(role.isDirect ? [] : [role.title])]
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .join(' · ');

type Backing = Pick<CheckedClaim, 'sentence' | 'status' | 'sourceKind' | 'sourceUrl'>;

function sourceText(claim: Backing): string | null {
  if (claim.sourceKind === 'job_post') return 'your job post';
  if (claim.sourceKind !== 'web_page' || !claim.sourceUrl) return null;
  if (!URL.canParse(claim.sourceUrl)) return null;
  const { hostname, pathname } = new URL(claim.sourceUrl);
  const path = pathname.replace(/\/$/, '');
  return `${hostname.replace(/^www\./, '')}${path.length <= 40 ? path : ''}`;
}

export function settleStudy(study: Study, claims: Backing[]): Study {
  return settle(study, (sentence) => {
    const claim = claims.find((item) => item.sentence === sentence && item.status === 'supported');
    return claim ? sourceText(claim) : null;
  });
}

/**
 * A case study as the candidate saved it, in its one form: the parts of it that the program
 * answers for are written again, and never taken from what was typed.
 */
export function savedStudy(body: string, role: Named, claims: Backing[]): string {
  const study = parseStudy(body);
  if (!study) return body;
  return printStudy(settleStudy({ ...study, madeFor: madeForLine(role) }, claims));
}
