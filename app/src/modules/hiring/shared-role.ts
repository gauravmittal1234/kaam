import { placesText } from '@/lib/places-text';
import { workText } from '@/lib/engagement';
import { getRole } from '@/modules/roles';
import { loadCompanyStanding } from '@/modules/companies';
import { publishedPay } from './format';
import { splitPosted } from './posted-text';
import { loadApplyMethod } from './role-queries';

/** What a link to a role says to somebody who is not signed in: what the company published. */
export interface SharedRole {
  roleId: number;
  title: string;
  companyId: number;
  companyName: string;
  place: string;
  /** "Full time · On site". Empty when the role does not say. */
  work: string;
  /** As posted. Null: none was. */
  pay: string | null;
  /** What the job is, as the company wrote it. */
  description: string;
  skills: string[];
  experience: string | null;
  /** They apply on Rolish. False: on a page of the company's own. */
  isOnRolish: boolean;
}

/**
 * A role posted on Rolish that is open, of a company Rolish has reviewed and not put on hold.
 * Every other one is null, the same as a number with no role, so that a link gives away nothing.
 */
export async function getSharedRole(roleId: number): Promise<SharedRole | null> {
  // Without a reader, a job somebody added for themselves is never found.
  const role = await getRole(roleId);
  if (!role || role.provider !== 'kaam' || !role.isOpen || role.isPrivate) return null;
  if (!(await loadCompanyStanding(role.companyId))?.mayBeWrittenTo) return null;
  const posted = await loadApplyMethod(roleId);
  return {
    roleId: role.id,
    title: role.title,
    companyId: role.companyId,
    companyName: role.companyName,
    place: placesText(role.locations.map(({ name }) => name)),
    work: workText({ ...role, workMode: posted?.workMode }),
    pay: publishedPay(role.pay),
    isOnRolish: posted?.applyMethod !== 'link',
    ...splitPosted(role.descriptionText),
  };
}
