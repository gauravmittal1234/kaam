import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getApplication, getCompanyRole, requireVerifiedHiringPage } from '@/modules/hiring';
import { ApplicationView, CompanyOnHold, type Progress } from '@/modules/hiring/components';
import { listForApplication, type TeamInterview } from '@/modules/interviews';
import { TeamInterviewsCard } from '@/modules/interviews/components';
import { listOffersForApplication, type TeamOffer } from '@/modules/offers';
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
  const { actor, isOnHold } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Application" />;
  const applicationId = idOf((await params).id);
  const query = await searchParams;
  const paged = {
    notesBefore: idOf(String(query.notesBefore)) ?? undefined,
    messagesBefore: idOf(String(query.messagesBefore)) ?? undefined,
  };
  // Only an application to the caller's own company is ever loaded.
  const application = applicationId ? await getApplication(actor, applicationId, paged) : null;
  if (!application) notFound();
  const now = new Date();
  const [interviews, offers, role] = await Promise.all([
    listForApplication(actor, application.applicationId, { now }),
    listOffersForApplication(actor, application.applicationId, { now }),
    getCompanyRole(actor, application.roleId),
  ]);
  const isClosed = application.stage === 'hired' || application.stage === 'not_moving_forward';
  return (
    <ApplicationView
      application={application}
      progress={{ interview: interviewState(interviews), offer: offerState(offers) }}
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

/** Of several interviews, the one that asks for something decides. */
function interviewState(interviews: TeamInterview[]): Progress['interview'] {
  if (interviews.some((item) => item.status === 'change_asked')) return 'times_asked';
  if (interviews.some((item) => item.status === 'proposed')) return 'offered';
  const booked = interviews.filter((item) => item.status === 'booked');
  if (booked.some((item) => !item.hasStarted)) return 'booked';
  return booked.length > 0 ? 'past' : 'none';
}

/** One that stands comes first; else the newest, if the candidate said no to it. */
function offerState(offers: TeamOffer[]): Progress['offer'] {
  const live = offers.find((offer) => offer.status === 'open' || offer.status === 'accepted');
  if (live) return live.status === 'accepted' ? 'accepted' : 'open';
  const newest = offers.reduce<TeamOffer | null>(
    (best, offer) => (best === null || offer.id > best.id ? offer : best),
    null,
  );
  return newest?.status === 'declined' ? 'declined' : 'none';
}
