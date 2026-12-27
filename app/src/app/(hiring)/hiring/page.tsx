import type { Metadata } from 'next';
import { panelStyles } from '@/components/forms';
import { getHiringAccount, getHiringHome, getHiringPageActor } from '@/modules/hiring';
import { CompanyOnHold, HiringHomeView, VerifyFirst } from '@/modules/hiring/components';
import { listUpcomingForCompany } from '@/modules/interviews';
import { UpcomingInterviewsCard } from '@/modules/interviews/components';

export const metadata: Metadata = { title: 'Hiring' };
export const dynamic = 'force-dynamic';

export default async function HiringHomePage() {
  const { user, actor, isOnHold } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Hiring" />;
  if (isOnHold) return <CompanyOnHold title="Hiring" />;
  // A hiring member only ever sees their own company.
  const [account, home, interviews] = await Promise.all([
    getHiringAccount(user),
    getHiringHome(actor),
    listUpcomingForCompany(actor),
  ]);
  return (
    <div className={panelStyles.stack}>
      <HiringHomeView account={account} home={home} />
      <UpcomingInterviewsCard interviews={interviews} />
    </div>
  );
}
