import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getCompany, getCompanyLogos } from '@/modules/companies';
import { getHiringAccount } from '@/modules/hiring';
import { CompanyView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Company' };
export const dynamic = 'force-dynamic';

/** The work email and the company it stands for. Before the check: the form for it. */
export default async function VerifyPage() {
  const user = await requirePageUser('hiring');
  const account = await getHiringAccount(user);
  const id = account.company?.id;
  const [company, logos] = await Promise.all([
    id ? getCompany(id) : null,
    getCompanyLogos(id ? [id] : []),
  ]);
  const facts = [
    { label: 'Industry', value: company?.facts.industry.value },
    { label: 'Funding', value: company?.facts.fundingStage.value },
    { label: 'People', value: company?.facts.sizeBand.value },
    { label: 'Based in', value: company?.facts.hqLocation.value },
  ].flatMap(({ label, value }) => (value ? [{ label, value }] : []));
  return <CompanyView account={account} facts={facts} logo={id ? logos.get(id) : null} />;
}
