/**
 * Companies: public company-level facts, each with where it came from, and the public
 * job board roles are read from. Other modules import from here only.
 */
import { errors } from '@/lib/errors';
import { loadBoardCompanies, loadCompany, writeBoardCompany } from './queries';
import { boardCompanyInputSchema, type BoardCompanyRef, type CompanyRecord } from './types';

export { COMPANY_SEED_LIST } from './seed-list';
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

export async function getCompany(id: number): Promise<CompanyRecord | null> {
  return loadCompany(id);
}

/** Every company whose roles are read from a public board. */
export async function listBoardCompanies(): Promise<BoardCompanyRef[]> {
  return loadBoardCompanies();
}
