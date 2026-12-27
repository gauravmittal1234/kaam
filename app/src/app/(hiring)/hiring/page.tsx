import type { Metadata } from 'next';
import { getCompanyLogos } from '@/modules/companies';
import { getHiringAccount, getHiringHome, getHiringPageActor } from '@/modules/hiring';
import { CompanyOnHold, HiringHomeView, VerifyFirst } from '@/modules/hiring/components';
import { listUpcomingForCompany } from '@/modules/interviews';
import { UpcomingInterviewsCard } from '@/modules/interviews/components';

export const metadata: Metadata = { title: 'Hiring' };
export const dynamic = 'force-dynamic';

export default async function HiringHomePage() {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Hiring" />;
  if (isOnHold) return <CompanyOnHold title="Hiring" isDeclined={isDeclined} />;
  // A hiring member only ever sees their own company.
  const [account, home, interviews] = await Promise.all([
    getHiringAccount(user),
    getHiringHome(actor),
    listUpcomingForCompany(actor),
  ]);
  const logos = await getCompanyLogos([actor.companyId]);
  return (
    <HiringHomeView
      account={account}
      home={home}
      logo={logos.get(actor.companyId)}
      aside={<UpcomingInterviewsCard interviews={interviews} />}
    />
  );
}
