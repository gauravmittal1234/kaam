import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getApplication, getCompanyRole, requireVerifiedHiringPage } from '@/modules/hiring';
import { ApplicationView, CompanyOnHold } from '@/modules/hiring/components';
import { listForApplication } from '@/modules/interviews';
import { TeamInterviewsCard } from '@/modules/interviews/components';
import { listOffersForApplication } from '@/modules/offers';
import { TeamOffersCard } from '@/modules/offers/components';

export const metadata: Metadata = { title: 'Application' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, isOnHold } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Application" />;
  const applicationId = idOf((await params).id);
  // Only an application to the caller's own company is ever loaded.
  const application = applicationId ? await getApplication(actor, applicationId) : null;
  if (!application) notFound();
  const now = new Date();
  const [interviews, offers, role] = await Promise.all([
    listForApplication(actor, application.applicationId, { now }),
    listOffersForApplication(actor, application.applicationId, { now }),
    getCompanyRole(actor, application.roleId),
  ]);
  const isClosed = application.stage === 'hired' || application.stage === 'not_moving_forward';
  return (
    <ApplicationView application={application}>
      <TeamInterviewsCard
        applicationId={application.applicationId}
        interviews={interviews}
        isClosed={isClosed}
        now={now}
      />
      <TeamOffersCard
        applicationId={application.applicationId}
        offers={offers}
        startWith={role?.engagement ?? undefined}
        isClosed={isClosed}
      />
    </ApplicationView>
  );
}
