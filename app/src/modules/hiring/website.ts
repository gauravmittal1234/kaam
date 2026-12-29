import { addCheckedWebsite } from '@/modules/companies';
import type { HiringActor } from './access';
import { inTransaction } from './queries';
import { assertNotOnHold, lockActorCompany } from './standing';

/**
 * Put the company's website on record: the domain its people showed they work at, and no other.
 * False when it has one already. Not while the company is on hold.
 */
export async function addCompanyWebsite(actor: HiringActor): Promise<boolean> {
  await inTransaction(async (tx) => assertNotOnHold(await lockActorCompany(tx, actor)));
  return addCheckedWebsite(actor.companyId);
}
