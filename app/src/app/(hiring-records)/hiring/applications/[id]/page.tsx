import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTeamVouch, listVouchesOnApplication } from '@/modules/growth';
import { TeamVouchCard, VouchNote } from '@/modules/growth/components';
import {
  getApplication,
  getCompanyRole,
  getScorecards,
  nextMove,
  requireVerifiedHiringPage,
} from '@/modules/hiring';
import { ApplicationView, CompanyOnHold } from '@/modules/hiring/components';
import { listForApplication, listTeamBusy, openInterviewText } from '@/modules/interviews';
import { Card, CardBody } from '@/components/ui';
import { InterviewDoor, TeamInterviewsCard } from '@/modules/interviews/components';
import { listOffersForApplication, postedTerms } from '@/modules/offers';
import { OfferForm, TeamOffersCard } from '@/modules/offers/components';
import { getAllowance } from '@/modules/plans';
import { PassLine } from '@/modules/plans/components';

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
  const [interviews, offers, role, busy, scores, allowance, own, others] = await Promise.all([
    listForApplication(actor, application.applicationId, { now }),
    listOffersForApplication(actor, application.applicationId, { now }),
    getCompanyRole(actor, application.roleId),
    listTeamBusy(actor, { now }),
    getScorecards(actor, application),
    getAllowance({ companyId: actor.companyId }, 'scorecard_role'),
    getTeamVouch(actor, application.applicationId, { now }),
    listVouchesOnApplication(actor, application.applicationId),
  ]);
  const isClosed = application.stage === 'hired' || application.stage === 'not_moving_forward';
  const { action: mainAction } = nextMove(application.state);
  const terms = {
    applicationId: application.applicationId,
    candidateName: application.candidateName,
    openInterview: openInterviewText(interviews),
    startWith: role?.engagement ?? undefined,
    posted: postedTerms({
      engagement: role?.engagement ?? null,
      pay: role?.pay ?? null,
      places: role?.places,
    }),
  };
  const hasLiveOffer = offers.some(({ status }) => status === 'open' || status === 'accepted');
  return (
    <ApplicationView
      application={application}
      scores={scores}
      vouch={
        <>
          {own.from && (own.vouch || own.canVouch) ? (
            <TeamVouchCard
              applicationId={application.applicationId}
              candidateName={application.candidateName}
              {...own.from}
              vouch={own.vouch}
            />
          ) : null}
          {others.length > 0 ? (
            <Card data-testid="vouches-of-others">
              <CardBody>
                {others.map(({ id, ...vouch }) => (
                  <VouchNote key={id} {...vouch} />
                ))}
              </CardBody>
            </Card>
          ) : null}
        </>
      }
      scorecardLeft={
        <PassLine allowance={allowance} back={`/hiring/roles/${application.roleId}`} />
      }
      doors={{
        interviews: (
          <InterviewDoor
            applicationId={application.applicationId}
            candidateName={application.candidateName}
            interviews={interviews}
            busy={busy}
            now={now}
          />
        ),
        offer: hasLiveOffer ? undefined : <OfferForm {...terms} isMain />,
      }}
      interviews={
        <TeamInterviewsCard
          applicationId={application.applicationId}
          candidateName={application.candidateName}
          interviews={interviews}
          busy={busy}
          isClosed={isClosed}
          isDoorShown={
            mainAction !== undefined && 'href' in mainAction && mainAction.href === '#interviews'
          }
          now={now}
        />
      }
      offers={<TeamOffersCard {...terms} offers={offers} isClosed={isClosed} />}
    />
  );
}
