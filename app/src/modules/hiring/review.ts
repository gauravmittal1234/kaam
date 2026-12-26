import { recordAudit } from '@/lib/audit';
import { errors } from '@/lib/errors';
import { isPersonalOrDisposable, registrableDomain } from './domains';
import {
  findCompanyByDomains,
  insertCompany,
  inTransaction,
  loadCompanyIdentity,
  loadHeldCompanies,
  loadStoredDomains,
  loadUnreviewedCompanies,
  lockWaitingHeldCompany,
  setCompanyEmailDomain,
  settleHeldCompanies,
} from './queries';

/**
 * A person's look at companies hiring users added. There is no admin screen: the
 * command-line script `npm run review:companies` calls these. No page, action or route may
 * call anything here but `getCompanyStanding`.
 */

/** Companies nobody has reviewed yet, and new names held because they are already taken. */
export async function listCompaniesToReview() {
  const [companies, held] = await Promise.all([loadUnreviewedCompanies(), loadHeldCompanies()]);
  return { companies, held };
}

export const HELD_DECISIONS = ['attached', 'created', 'refused'] as const;
export type HeldDecision = (typeof HELD_DECISIONS)[number];

/**
 * Settle a held company. attached: it is the company already here, and this is its email
 * domain. created: a different, real company with the same name, added as reviewed.
 * refused: neither. The person who asked then checks their work email again; nobody is
 * put into a company by this.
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
export async function getCompanyStanding(
  companyId: number,
): Promise<{ domain: string | null; isReviewed: boolean } | null> {
  const company = await loadCompanyIdentity(companyId);
  return company && { domain: company.domain, isReviewed: company.isReviewed };
}
