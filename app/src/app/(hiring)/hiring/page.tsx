import type { Metadata } from 'next';
import {
  getApplication,
  getHiringAccount,
  getHiringHome,
  getHiringPageActor,
  listArrivals,
} from '@/modules/hiring';
import { CompanyOnHold, HiringHomeView, VerifyFirst } from '@/modules/hiring/components';
import { listUpcomingForCompany } from '@/modules/interviews';
import { UpcomingInterviewsCard } from '@/modules/interviews/components';

export const metadata: Metadata = { title: 'Hiring' };
export const dynamic = 'force-dynamic';

const READ_HERE = 5;

export default async function HiringHomePage() {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Hiring" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Hiring" isDeclined={isDeclined} />;
  // A hiring member only ever sees their own company.
  const now = new Date();
  const [account, home, interviews, arrivals] = await Promise.all([
    getHiringAccount(user),
    getHiringHome(actor),
    listUpcomingForCompany(actor),
    listArrivals(actor, { now }),
  ]);
  // The new applicants at the front of the line, to read and decide on without leaving.
  const applications = await Promise.all(
    home.attention
      .filter((item) => item.kind === 'new_application')
      .slice(0, READ_HERE)
      .map((item) => getApplication(actor, item.applicationId, {}, { now })),
  );
  return (
    <HiringHomeView
      account={account}
      home={home}
      applications={applications.filter((item) => item !== null)}
      arrivals={arrivals}
      now={now}
      aside={<UpcomingInterviewsCard interviews={interviews} />}
    />
  );
}
