import { sqlPool, type Sql } from '@/lib/db/tx';
import { isSameCompanyName } from '@/lib/company-name';
import { errors } from '@/lib/errors';
import { domainBelongsTo, domainOfEmail, WORK_EMAIL_RECHECK_DAYS } from '@/modules/hiring';
import { getConfirmedProfile } from '@/modules/profile';
import {
  loadCompanyRow,
  loadListedProfile,
  loadPerson,
  loadProfileOf,
  type CompanyRow,
  type PersonRow,
  type ProfileRow,
} from './queries';

/**
 * Who may see whom. An insider's employer must not learn from Rolish that they do this, so:
 *
 * 1. Insider sessions are for candidates. Every function a person can reach starts with
 *    `assertCandidate`, which reads the account's kind from the database and refuses a
 *    hiring account, whatever else it holds.
 * 2. A candidate never sees an insider at a company they work for themselves, as far as
 *    Rolish can tell: from their own work-email check (even one that has lapsed), from the
 *    address they sign in with, or from the current job on their own profile.
 * 3. Nobody is shown more than a first name, a role and a company, before or after booking.
 */

export const INSIDER_NOT_FOUND = 'That insider was not found.';
export const SESSION_NOT_FOUND = 'That session was not found.';

export async function assertCandidate(userId: number, tx: Sql = sqlPool()): Promise<PersonRow> {
  const person = await loadPerson(userId, tx);
  if (person?.kind !== 'candidate') throw errors.forbidden();
  return person;
}

/** A work-email check counts if it was made after this moment. */
export const checkedSince = (now: Date): Date =>
  new Date(now.getTime() - WORK_EMAIL_RECHECK_DAYS * 24 * 60 * 60 * 1000);

export const sitsAtCompany = (email: string, company: CompanyRow): boolean => {
  const domain = domainOfEmail(email);
  return domain !== null && company.domains.some((own) => domainBelongsTo(domain, own));
};

/** Does this candidate work at a company, as far as Rolish can tell? */
export async function employerTest(viewer: PersonRow): Promise<(company: CompanyRow) => boolean> {
  const [own, profile] = await Promise.all([
    loadProfileOf(viewer.id),
    getConfirmedProfile(viewer.id),
  ]);
  const ownCompany = own?.companyId ? await loadCompanyRow(own.companyId) : null;
  const names = (profile?.experience ?? [])
    .filter((job) => job.isCurrent)
    .map((job) => job.company);
  if (ownCompany) names.push(ownCompany.name);
  return (company) =>
    company.id === ownCompany?.id ||
    sitsAtCompany(viewer.email, company) ||
    names.some((name) => isSameCompanyName(name, company.name));
}

/** An insider this candidate may see and book, or null. */
export async function findVisibleInsider(
  viewer: PersonRow,
  insiderId: number,
  now: Date,
): Promise<ProfileRow | null> {
  const profile = await loadListedProfile(insiderId, checkedSince(now));
  if (!profile?.companyId || profile.userId === viewer.id) return null;
  const company = await loadCompanyRow(profile.companyId);
  if (!company || (await employerTest(viewer))(company)) return null;
  return profile;
}

/** "Asha" for "Asha Surname". The other person in a session never sees more. */
export const firstNameOf = (name: string | null): string =>
  name?.trim().split(/\s+/)[0] || 'A candidate';
