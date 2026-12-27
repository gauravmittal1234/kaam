import type { Metadata } from 'next';
import { getCompany, getCompanyLogos } from '@/modules/companies';
import { DeleteAccount } from '@/modules/account-deletion/components/DeleteAccount';
import { getHiringAccount, getHiringPageActor, listCompanyRoles, listTeam } from '@/modules/hiring';
import { CompanyView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Company' };
export const dynamic = 'force-dynamic';

/** The work email and the company it stands for. Before the check: the form for it. */
export default async function VerifyPage() {
  const { user, actor, isOnHold } = await getHiringPageActor();
  const account = await getHiringAccount(user);
  const id = account.company?.id;
  const [company, logos, roles, team] = await Promise.all([
    id ? getCompany(id) : null,
    getCompanyLogos(id ? [id] : []),
    actor && !isOnHold ? listCompanyRoles(actor) : [],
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
      logo={id ? logos.get(id) : null}
      roles={roles}
      team={team}
      signInEmail={user.email}
      deletion={<DeleteAccount email={user.email} kind="hiring" hasComingBooking={false} />}
    />
  );
}
