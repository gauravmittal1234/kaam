import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, CardBody, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listAssistantDrafts } from '@/modules/assistant';
import { getOwnApplicationForPitch } from '@/modules/hiring';
import { OwnApplicationCard } from '@/modules/hiring/components';
import { listOwnInterviews } from '@/modules/interviews';
import { AddOutsideInterview, OwnInterviewList } from '@/modules/interviews/components';
import { listNextSteps, type NextStep } from '@/modules/next-steps';
import { listNotes } from '@/modules/notetaker';
import { TrackerNotesCard } from '@/modules/notetaker/components';
import { listOwnOffers } from '@/modules/offers';
import { AddOutsideOffer, OwnOfferList } from '@/modules/offers/components';
import { getTrackerPitch, mailState } from '@/modules/outreach';
import {
  AddElsewhere,
  outreachStyles as styles,
  TrackerDetail,
  type ApplicationStep,
} from '@/modules/outreach/components';
import { getPayView } from '@/modules/pay';
import { PayCard } from '@/modules/pay/components';
import { listPitches } from '@/modules/pitch';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { PrepareForRoleButton } from '@/modules/prep/components';

export const metadata: Metadata = { title: 'Application' };
export const dynamic = 'force-dynamic';

export default async function ApplicationPage({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const { pitchId: rawId } = await params;
  const pitchId = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  // Only the caller's own pitch is ever loaded. Anyone else's is the same as none.
  const view = pitchId && pitchId <= 2_147_483_647 ? await getTrackerPitch(user.id, pitchId) : null;
  if (!view || !pitchId) notFound();
  // Where the company's hiring team on Rolish has moved it, if the pitch reached them.
  const [application, interviews, offers, assistantDrafts, notes, steps, pitches] =
    await Promise.all([
      getOwnApplicationForPitch(user.id, pitchId),
      listOwnInterviews(user.id, { pitchId }),
      listOwnOffers(user.id, { pitchId }),
      listAssistantDrafts(user.id, view.followUps),
      listNotes(user.id, { pitchId }),
      listNextSteps(user.id),
      listPitches(user.id),
    ]);
  const roleId = pitches.find((pitch) => pitch.id === pitchId)?.roleId ?? null;
  const [prepId, pay] =
    roleId === null
      ? [null, null]
      : await Promise.all([findPrepIdForRole(user.id, roleId), getPayView(user.id, roleId)]);

  const found = steps.find((step) =>
    [
      ...offers.map((offer) => `offer-${offer.id}`),
      ...interviews.flatMap((item) => [`times-${item.id}`, `interview-${item.id}`]),
      ...(application ? [`message-${application.applicationId}`] : []),
      ...['reply', 'follow-up', 'send', 'review', 'failed'].map((kind) => `${kind}-${pitchId}`),
    ].includes(step.key),
  );
  const isPreparing = found?.key.startsWith('interview-') ?? false;
  const canPrepare = isPrepOn();

  const interviewsCard =
    interviews.length > 0 ? (
      <Card key="interviews" data-testid="tracker-interviews">
        <CardHeader title={interviews.length === 1 ? 'Your interview' : 'Your interviews'} />
        <OwnInterviewList
          interviews={interviews}
          withTitle={false}
          canPrepare={canPrepare && !isPreparing && prepId === null}
        />
        <div className={styles.section}>
          <AddOutsideInterview pitchId={pitchId} />
        </div>
      </Card>
    ) : null;
  const offersCard =
    offers.length > 0 ? (
      <Card key="offers" data-testid="tracker-offers">
        <CardHeader title={offers.length === 1 ? 'Your offer' : 'Your offers'} />
        <OwnOfferList offers={offers} withTitle={false} />
        <div className={styles.section}>
          <AddOutsideOffer pitchId={pitchId} />
        </div>
      </Card>
    ) : null;

  return (
    <TrackerDetail
      view={view}
      mail={await mailState(user.id)}
      assistantDrafts={assistantDrafts}
      step={found ? stepHere(found, pitchId) : null}
      hasInterview={interviews.length > 0}
      hasOffer={offers.length > 0}
      after={
        <AddElsewhere
          interview={
            interviews.length === 0 ? <AddOutsideInterview pitchId={pitchId} /> : undefined
          }
          offer={offers.length === 0 ? <AddOutsideOffer pitchId={pitchId} /> : undefined}
        />
      }
      rail={
        <>
          {/* Offered strongly, as the next step, only once an interview is booked. */}
          {roleId !== null && !isPreparing && (prepId !== null || canPrepare) ? (
            <Card>
              <CardHeader
                title="Interview prep"
                subtitle="What the company does, the questions to expect, and answers from your own work."
              />
              <CardBody>
                <PrepareForRoleButton roleId={roleId} roleTitle={view.roleTitle} prepId={prepId} />
              </CardBody>
            </Card>
          ) : null}
          {notes.length > 0 ? <TrackerNotesCard items={notes} /> : null}
          {pay ? <PayCard view={pay} /> : null}
        </>
      }
    >
      {offersCard}
      {interviewsCard}
      {application ? <OwnApplicationCard application={application} /> : null}
    </TrackerDetail>
  );
}

/** The step as this page shows it. When the thing to do is a card on this page, no button. */
function stepHere(step: NextStep, pitchId: number): ApplicationStep {
  const isHere = step.href === `/tracker/${pitchId}`;
  return {
    title: step.title,
    when: step.when,
    action: isHere ? undefined : { label: step.action, href: step.href },
  };
}
