import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { loadCompanyStanding, type CompanyStanding } from '@/modules/companies';
import type { StaffQueue } from '@/modules/staff';
import { tellHeldDecision } from './decision-notices';
import { isPersonalOrDisposable, registrableDomain } from './domains';
import {
  findCompanyByDomains,
  insertCompany,
  inTransaction,
  loadHeldCompanies,
  loadStoredDomains,
  loadUnreviewedCompanies,
  lockWaitingHeldCompany,
  setCompanyEmailDomain,
  settleHeldCompanies,
} from './queries';
import { loadRoleTotals } from './role-queries';

/**
 * A person's look at companies hiring users added, through the staff desk
 * (`src/app/(staff)`) or `npm run review:companies`. No other page, action or route may call
 * anything here but `getCompanyStanding` (see `src/app/(staff)/wall.test.ts`).
 */

/** Companies nobody has reviewed yet, and new names held because they are already taken. */
export async function listCompaniesToReview() {
  const [companies, held] = await Promise.all([loadUnreviewedCompanies(), loadHeldCompanies()]);
  return { companies, held };
}

/** What a company has on Rolish, for the people who decide about it: roles, and counts only. */
export async function listRolesForStaff(companyId: number) {
  return (await loadRoleTotals(companyId)).map(({ provider, firstSeenAt, closedAt, ...role }) => ({
    ...role,
    isPostedHere: provider === 'kaam',
    isOpen: closedAt === null,
    listedAt: firstSeenAt,
  }));
}

/** Shared with the alerts. */
export const companiesQueue: StaffQueue = {
  key: 'companies',
  label: 'Companies to review',
  quietMinutes: 30,
  load: async () =>
    (await loadUnreviewedCompanies()).map(({ id, createdAt }) => ({
      id,
      since: createdAt,
      clocks: [],
    })),
};
export const heldCompaniesQueue: StaffQueue = {
  key: 'held_companies',
  label: 'Held company names',
  quietMinutes: 30,
  load: async () =>
    (await loadHeldCompanies()).map(({ id, createdAt }) => ({ id, since: createdAt, clocks: [] })),
};

export const HELD_DECISIONS = ['attached', 'created', 'refused'] as const;
export type HeldDecision = (typeof HELD_DECISIONS)[number];

/**
 * Settle a held company. attached: it is the company already here, and this is its email
 * domain. created: a different, real company with the same name, added as reviewed.
 * refused: neither. The person who asked then checks their work email again; nobody is
 * put into a company by this. They are told by email that it is settled.
 */
export async function resolveHeldCompany(
  heldId: number,
  decision: HeldDecision,
  options: { now?: Date } = {},
): Promise<{ companyId: number }> {
  const now = options.now ?? new Date();
  return inTransaction(async (tx) => {
    const held = await lockWaitingHeldCompany(tx, heldId);
    if (!held) throw errors.notFound('No company is held under that number.');
    const owner =
      decision === 'refused' ? null : await findCompanyByDomains([held.emailDomain], tx);
    if (owner) {
      throw errors.conflict(
        `Another company (${owner.id}) has that domain by now. Refuse this one, or change that company by hand.`,
      );
    }
    let companyId = held.matchedCompanyId;
    if (decision === 'attached') {
      if (!(await setCompanyEmailDomain(tx, companyId, held.emailDomain, now))) {
        throw errors.conflict(
          'That company already has an email domain, and it is never replaced. Refuse this one, or change the company by hand.',
        );
      }
    } else if (decision === 'created') {
      const company = await insertCompany(tx, {
        name: held.name,
        emailDomain: held.emailDomain,
        createdByUserId: held.userId,
        reviewedAt: now,
      });
      companyId = company.id;
    }
    await tellHeldDecision(tx, held.emailDomain, decision);
    await settleHeldCompanies(tx, held.emailDomain, decision, now);
    await recordAudit(
      {
        action: 'company.held_resolved',
        subjectType: 'company',
        subjectId: companyId,
        detail: { heldCompanyId: heldId, decision },
      },
      tx,
    );
    return { companyId };
  });
}

export interface DoubtfulDomain {
  companyId: number;
  name: string;
  domain: string;
  problem: string;
}

/**
 * Stored company domains that today's rule would refuse. A report only: which company a
 * person or a role belongs to is never changed here.
 */
export async function listDoubtfulDomains(): Promise<DoubtfulDomain[]> {
  const rows = await loadStoredDomains();
  return rows.flatMap((row) =>
    [...new Set([row.emailDomain, row.websiteDomain])].flatMap((domain) => {
      if (!domain) return [];
      const problem = !registrableDomain(domain)
        ? 'a shared ending, or on no list of endings: unrelated people can hold names under it'
        : isPersonalOrDisposable(domain)
          ? 'on a list of personal or throwaway mail providers'
          : null;
      return problem ? [{ companyId: row.id, name: row.name, domain, problem }] : [];
    }),
  );
}

/** What a candidate is told about the company behind a role. */
export async function getCompanyStanding(companyId: number): Promise<CompanyStanding | null> {
  return loadCompanyStanding(companyId);
}
