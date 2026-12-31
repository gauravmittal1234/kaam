import type { Metadata } from 'next';
import { getCompany, getCompanyLogos, OWN_FACT_CHOICES } from '@/modules/companies';
import { getOwnRate } from '@/modules/answers';
import { OwnRate } from '@/modules/answers/components';
import { getHiringAccount, getHiringPageActor, listTeam } from '@/modules/hiring';
import { CompanyView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Company' };
export const dynamic = 'force-dynamic';

/** The work email and the company it stands for. Before the check: the form for it. */
export default async function VerifyPage() {
  const { user, actor, isOnHold } = await getHiringPageActor();
  const account = await getHiringAccount(user);
  const id = account.company?.id;
  const [company, logos, rate, team] = await Promise.all([
    id ? getCompany(id) : null,
    getCompanyLogos(id ? [id] : []),
    actor && !isOnHold ? getOwnRate(actor.companyId) : null,
    actor && !isOnHold ? listTeam(actor) : [],
  ]);
  const facts = [
    { label: 'Industry', value: company?.facts.industry.value },
    { label: 'Funding', value: company?.facts.fundingStage.value },
    { label: 'People', value: company?.facts.sizeBand.value },
    { label: 'Based in', value: company?.facts.hqLocation.value },
  ].flatMap(({ label, value }) => (value ? [{ label, value }] : []));
  return (
    <CompanyView
      account={account}
      facts={facts}
      own={
        actor && !isOnHold && company
          ? {
              name: company.name,
              website: company.websiteDomain,
              domain: account.company?.domain ?? null,
              place: company.facts.hqLocation.value,
              isListedByRolish: company.isListedByRolish,
              isReviewed: account.company?.isReviewed ?? false,
              about: company.about,
              industry: company.facts.industry.value,
              fundingStage: company.facts.fundingStage.value,
              sizeBand: company.facts.sizeBand.value,
              choices: OWN_FACT_CHOICES,
            }
          : null
      }
      logo={id ? logos.get(id) : null}
      website={company?.websiteDomain ?? null}
      answers={
        actor && !isOnHold && account.company ? (
          <OwnRate rate={rate} companyName={account.company.name} />
        ) : null
      }
      team={team}
    />
  );
}
