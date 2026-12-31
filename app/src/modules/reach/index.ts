/**
 * Two ways in that start from the candidate and not from a job board: a job they found
 * themselves, and a company they want to write to that has posted none. Each becomes a role
 * only they can see (`@/modules/roles`, provider 'added' or 'direct'), so the match, the pitch,
 * the tracker, preparation and offers work on it like on any other.
 * Other modules import from here only.
 */
import { cautionsIn } from './cautions';
import type { Caution } from './caution-text';
import { closedLineIn } from './text';

export { readJob } from './read';
export { addJob, keepAppliedJob, removeJob, weighJob } from './save';
export { searchCompanies, writeToCompany } from './direct';
export { CAUTION_TEXT, type Caution, type CautionKind } from './caution-text';
export { isJobSite, onlyLinkIn, readLink, type JobLink } from './link';
export { payIn, readPay } from './text';
export type { CompanyChoice, JobDraft, JobRead } from './types';

/** What to warn of on the page of a job the candidate added. */
export const lookOver = (posting: string): { cautions: Caution[]; closedLine: string | null } => ({
  cautions: cautionsIn(posting),
  closedLine: closedLineIn(posting),
});
