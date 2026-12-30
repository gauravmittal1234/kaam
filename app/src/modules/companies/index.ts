/**
 * Companies: public company-level facts, each with where it came from, and the public
 * job board roles are read from. Other modules import from here only.
 */
import { getConfig } from '@/lib/config';
import { errors } from '@/lib/errors';
import {
  loadBoardCompanies,
  loadCompany,
  loadKnownBoards,
  writeBoardCompany,
  writeCheckedDomainAsWebsite,
  writeSampleCompany,
} from './queries';
import { queueCompanyLogo } from './logos';
import { COMPANY_SEED_LIST, SMARTRECRUITERS_SEED_LIST } from './seed-list';
import {
  boardCompanyInputSchema,
  sampleCompanyInputSchema,
  type BoardCompanyInput,
  type BoardCompanyRef,
  type CompanyRecord,
} from './types';

export { COMPANY_SEED_LIST } from './seed-list';
export { HOLD_REASONS, type HoldReason } from '@/lib/db/schema';
export {
  COMPANY_HELD_HIRING_JOB,
  COMPANY_HELD_INSIDERS_JOB,
  COMPANY_HELD_OUTREACH_JOB,
  declineCompany,
  findCompaniesByName,
  holdCompany,
  liftCompanyHold,
  listCompaniesOnHold,
} from './holds';
export {
  COMPANY_IS_REVIEWED,
  companyIsReviewedSql,
  companyMayBeWrittenToSql,
  loadCompanyStanding,
  loadCompanyStandings,
  lockCompanyStanding,
  type CompanyStanding,
} from './standing';
export {
  COMPANY_LOGO_JOB,
  COMPANY_LOGOS_SWEEP_JOB,
  companyLogosByName,
  getCompanyLogos,
  loadLogoImage,
  queueCompanyLogo,
  type CompanyLogos,
} from './logos';
export {
  findBoardCompany,
  findCompanyToWriteTo,
  savePrivateCompany,
  searchReviewedCompanies,
} from './private';
export { OWN_FACT_CHOICES, saveOwnFacts } from './own-words';
export { FACT_FIELDS, type FactField } from './schema';
export {
  BOARD_PROVIDERS,
  type BoardCompanyInput,
  type BoardCompanyRef,
  type BoardProvider,
  type CompanyRecord,
  type Fact,
  type FactSource,
} from './types';

/** Add a company by its public job board, or update the one already on that board. */
export async function upsertBoardCompany(
  input: unknown,
): Promise<{ id: number; created: boolean }> {
  const parsed = boardCompanyInputSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the company details.');
  }
  return writeBoardCompany(parsed.data);
}

/** The companies whose boards may be read as this server is set up. */
export const curatedCompanies = (): BoardCompanyInput[] =>
  getConfig().isSmartRecruitersOn
    ? [...COMPANY_SEED_LIST, ...SMARTRECRUITERS_SEED_LIST]
    : COMPANY_SEED_LIST;

/**
 * Add the curated companies that are not on record yet, and say how many were added.
 * One that is already there is left as it is, and one that was taken off stays off.
 */
export async function addMissingCuratedCompanies(): Promise<number> {
  const known = await loadKnownBoards();
  let added = 0;
  for (const entry of curatedCompanies()) {
    if (known.has(`${entry.board.provider}/${entry.board.token.toLowerCase()}`)) continue;
    await upsertBoardCompany(entry);
    added += 1;
  }
  return added;
}

/**
 * Add or update a made-up company for sample data. It has no job board, so nothing is
 * ever fetched for it, and its name must contain "(fictional)".
 */
export async function upsertSampleCompany(
  input: unknown,
): Promise<{ id: number; created: boolean }> {
  const parsed = sampleCompanyInputSchema.safeParse(input);
  if (!parsed.success) {
    throw errors.validation(parsed.error.issues[0]?.message ?? 'Check the company details.');
  }
  return writeSampleCompany(parsed.data);
}

export async function getCompany(id: number): Promise<CompanyRecord | null> {
  return loadCompany(id);
}

/** Every company whose roles are read from a public board, as this server is set up. */
export async function listBoardCompanies(): Promise<BoardCompanyRef[]> {
  const { isSmartRecruitersOn } = getConfig();
  return (await loadBoardCompanies()).filter(
    (company) => company.provider !== 'smartrecruiters' || isSmartRecruitersOn,
  );
}

/**
 * The company's own people add its website: always the domain their work email was checked at. Its
 * logo is then looked for there, once the company is reviewed. False when it has a website already.
 */
export async function addCheckedWebsite(companyId: number): Promise<boolean> {
  const domain = await writeCheckedDomainAsWebsite(companyId);
  if (domain) await queueCompanyLogo(companyId);
  return domain !== null;
}
