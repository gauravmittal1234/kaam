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

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Application" isDeclined={isDeclined} />;
  const applicationId = idOf((await params).id);
  const query = await searchParams;
  const paged = {
    notesBefore: idOf(String(query.notesBefore)) ?? undefined,
    messagesBefore: idOf(String(query.messagesBefore)) ?? undefined,
  };
  // Only an application to the caller's own company is ever loaded.
  const now = new Date();
  const application = applicationId
    ? await getApplication(actor, applicationId, paged, { now })
    : null;
  if (!application) notFound();
  const [interviews, offers, role] = await Promise.all([
    listForApplication(actor, application.applicationId, { now }),
    listOffersForApplication(actor, application.applicationId, { now }),
    getCompanyRole(actor, application.roleId),
  ]);
  const isClosed = application.stage === 'hired' || application.stage === 'not_moving_forward';
  return (
    <ApplicationView
      application={application}
      interviews={
        <TeamInterviewsCard
          applicationId={application.applicationId}
          interviews={interviews}
          isClosed={isClosed}
          now={now}
        />
      }
      offers={
        <TeamOffersCard
          applicationId={application.applicationId}
          offers={offers}
          startWith={role?.engagement ?? undefined}
          isClosed={isClosed}
        />
      }
    />
  );
}
