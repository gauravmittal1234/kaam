import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Card, CardHeader, DrawerButton, Said } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
import { CompanyLink } from '@/modules/company-pages/components/CompanyLink';
import { listAssistantDrafts } from '@/modules/assistant';
import { getCompanyLogos } from '@/modules/companies';
import { formerlyText, getOwnApplicationForPitch } from '@/modules/hiring';
import { OwnApplicationCard } from '@/modules/hiring/components';
import { listOwnInterviews } from '@/modules/interviews';
import { AddOutsideInterview, OwnInterviewList } from '@/modules/interviews/components';
import { isNews, listNextSteps, type NextStep, titleBeside } from '@/modules/next-steps';
import { isNotetakerOn, listNotes } from '@/modules/notetaker';
import { TrackerNotesCard } from '@/modules/notetaker/components';
import { listOwnOffers } from '@/modules/offers';
import { AddOutsideOffer, OwnOfferList } from '@/modules/offers/components';
import { getConversation, getTrackerPitch, mailState, reachedStage } from '@/modules/outreach';
import { DoorsLink } from '@/modules/doors/components/DoorsLink';
import { AddElsewhere, TrackerDetail, type ApplicationStep } from '@/modules/outreach/components';
import { giftTerms, kindText, listOwnVouches, mayNudge } from '@/modules/growth';
import { InviteNudge, OwnVouches } from '@/modules/growth/components';
import { getFinding } from '@/modules/people';
import { MoreMenu } from '@/modules/matching/components';
import { TimelineItem } from '@/modules/outreach/components/ApplicationView';
import { getPayView } from '@/modules/pay';
import { PayCard } from '@/modules/pay/components';
import { listPitches } from '@/modules/pitch';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { PrepareForRoleButton } from '@/modules/prep/components';
import { linkTo, listConnectionsAtCompany, placesOf } from '@/modules/network';
import { AddPerson } from '@/modules/network/components';
import { getConfirmedProfile } from '@/modules/profile';
import { getReminder } from '@/modules/reminders';
import { ApplicationReminder, RemindInAWeek } from '@/modules/reminders/components';
import { proposedTimes } from '../../proposed-times';
import { WordIn } from '../../../(candidate)/matches/WordIn';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getTrackerPitch(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).pitchId);
  return { title: own ? 'Application' : 'Application not found' };
}

export default async function ApplicationPage({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const { pitchId: rawId } = await params;
  const pitchId = Number(rawId);
  const view = await loadOwn(rawId);
  if (!view) notFound();
  // Where the company's hiring team on Rolish has moved it, if the pitch reached them.
  const [application, allInterviews, offers, assistantDrafts, notes, steps, pitches] =
    await Promise.all([
      getOwnApplicationForPitch(user.id, pitchId),
      listOwnInterviews(user.id),
      listOwnOffers(user.id, { pitchId }),
      listAssistantDrafts(user.id, view.followUps),
      listNotes(user.id, { pitchId }),
      listNextSteps(user.id),
      listPitches(user.id),
    ]);
  const interviews = allInterviews.filter((item) => item.pitchId === pitchId);
  const roleId = pitches.find((pitch) => pitch.id === pitchId)?.roleId ?? null;
  const [prepId, pay] =
    roleId === null
      ? [null, null]
      : await Promise.all([findPrepIdForRole(user.id, roleId), getPayView(user.id, roleId)]);

  const [logos, formerly] = await Promise.all([
    getCompanyLogos([view.companyId]),
    view.companyId === null ? '' : formerlyText(view.companyId),
  ]);
  // News of the stage is what this page itself says: only something to do goes on top.
  const found = steps.find((step) => step.pitchId === pitchId && !isNews(step));
  const isPreparing = found?.key.startsWith('interview-') ?? false;
  const canPrepare = isPrepOn();

  // Offered strongly, as the next step, only once an interview is booked.
  const prep =
    roleId !== null && !isPreparing && (prepId !== null || canPrepare) ? (
      <PrepareForRoleButton roleId={roleId} roleTitle={view.roleTitle} prepId={prepId} />
    ) : null;
  // Offered in the list, beside the interview it is for.
  const isPrepShown = canPrepare && !isPreparing && prepId === null;
  const isAnswered = ['replied', 'interview', 'offer'].includes(view.stage);
  // What is there says how far it has got, even where the pitch itself was not moved along.
  const isOver = ['closed', 'not_a_fit', 'withdrawn'].includes(view.stage);
  const stage = reachedStage(view.stage, { interviews, offers });

  // The time their last reply suggests, to keep from here too. One kept is on this page already.
  const conversation = view.replyCount > 0 ? await getConversation(user.id, pitchId) : null;
  const suggested = conversation && proposedTimes(conversation, allInterviews, new Date()).at(-1);

  // A shared inbox is nobody: the ways on are people there, and coming back to it.
  const isAlone =
    view.sentAt !== null &&
    stage === 'sent' &&
    ![view.first, ...view.followUps].some((message) => message?.toName);
  const hasReminder = isAlone && (await getReminder(user.id, pitchId)) !== null;

  // Written after a no, about this one application.
  const vouches = isOver
    ? (await listOwnVouches(user.id)).filter((vouch) => vouch.pitchId === pitchId)
    : [];
  const isFindable = vouches.length > 0 && (await getFinding(user.id)).isOn;
  // Once in all, while the good news is fresh.
  const lastReply = view.timeline.findLast((event) => event.kind === 'reply_received');
  const isNudged =
    !isOver &&
    (await mayNudge(user.id, { sentAt: view.sentAt, repliedAt: lastReply?.occurredAt ?? null }));
  return (
    <TrackerDetail
      view={view}
      logo={logos.get(view.companyId)}
      company={
        <>
          <CompanyLink id={view.companyId} name={view.companyName} />
          {shownName(formerly)}
        </>
      }
      mail={await mailState(user.id)}
      assistantDrafts={assistantDrafts}
      step={found ? stepHere(found, pitchId, view.companyName) : null}
      stage={stage}
      interviews={interviews.length}
      offers={offers.length}
      adds={{
        interview: (
          <AddOutsideInterview
            pitchId={pitchId}
            label="Add the time"
            size="md"
            variant={view.stage === 'interview' && !view.team ? 'primary' : 'outline'}
          />
        ),
        offer: (
          <AddOutsideOffer pitchId={pitchId} label="Add the offer" size="md" variant="primary" />
        ),
      }}
      time={suggested && !suggested.isKept ? suggested.line : null}
      add={
        <>
          {isOver ? null : <DoorsLink pitchId={pitchId} variant="ghost" />}
          <MoreMenu label="Add" about={view.roleTitle}>
            <AddElsewhere>
              <AddOutsideInterview pitchId={pitchId} variant="ghost" />
              <AddOutsideOffer pitchId={pitchId} variant="ghost" />
            </AddElsewhere>
          </MoreMenu>
        </>
      }
      // While nobody has answered, pay is on the page of the job.
      foot={
        isOver || (isAlone && !hasReminder) ? null : (
          <ApplicationReminder
            userId={user.id}
            pitchId={pitchId}
            about={`${view.roleTitle}, ${shownName(view.companyName)}`}
          />
        )
      }
      ways={
        isAlone ? (
          <Ways
            userId={user.id}
            pitchId={pitchId}
            hasReminder={hasReminder}
            role={{
              id: roleId,
              title: view.roleTitle,
              companyId: view.companyId,
              companyName: view.companyName,
            }}
          />
        ) : null
      }
      after={
        isNudged ? null : (
          <OwnVouches
            items={vouches.map((vouch) => ({ ...vouch, kind: kindText(vouch.kind) }))}
            isFindable={isFindable}
          />
        )
      }
      last={
        isNudged ? (
          <InviteNudge isAnswered={lastReply !== undefined} pitches={giftTerms().pitches} />
        ) : null
      }
      aside={pay && isAnswered ? <PayCard view={pay} /> : null}
    >
      {offers.length > 0 ? (
        <TimelineItem icon="star" needsYou={offers.some((offer) => offer.status === 'open')}>
          <Card data-testid="tracker-offers">
            <CardHeader title={offers.length === 1 ? 'Your offer' : 'Your offers'} />
            <OwnOfferList offers={offers} withTitle={false} />
          </Card>
        </TimelineItem>
      ) : null}
      {interviews.length > 0 ? (
        <TimelineItem
          icon="calendar"
          needsYou={interviews.some((interview) => interview.status === 'proposed')}
        >
          <Card data-testid="tracker-interviews">
            <CardHeader
              title={interviews.length === 1 ? 'Your interview' : 'Your interviews'}
              actions={isPrepShown ? null : prep}
            />
            <OwnInterviewList
              interviews={interviews}
              others={allInterviews}
              withTitle={false}
              canPrepare={isPrepShown}
              canRecord={isNotetakerOn()}
            />
          </Card>
        </TimelineItem>
      ) : null}
      {notes.length > 0 ? (
        <TimelineItem icon="mic">
          <TrackerNotesCard items={notes} />
        </TimelineItem>
      ) : null}
      {application ? (
        <TimelineItem icon="people" needsYou={application.needsAnswer}>
          <OwnApplicationCard
            application={application}
            isAskedAbove={/^(answer-hiring|message)-/.test(found?.key ?? '')}
          />
        </TimelineItem>
      ) : null}
      {interviews.length === 0 && prep && isAnswered ? (
        <TimelineItem icon="idea">
          <Card id="prep">
            <CardHeader title="Interview prep" actions={prep} />
          </Card>
        </TimelineItem>
      ) : null}
    </TrackerDetail>
  );
}

/** With nobody there known by name: somebody the candidate knows there, and a reminder. */
async function Ways({
  userId,
  pitchId,
  hasReminder,
  role,
}: {
  userId: number;
  pitchId: number;
  hasReminder: boolean;
  role: { id: number | null; title: string; companyId: number; companyName: string };
}) {
  const { id, companyName } = role;
  const known = await listConnectionsAtCompany(userId, role.companyId);
  const first = known.people[0];
  if (first && id !== null) {
    return (
      <>
        <DrawerButton
          title={`People you know at ${shownName(companyName)}`}
          label={known.total === 1 ? `Write to ${first.firstName}` : 'Write to someone you know'}
          variant="primary"
        >
          <WordIn userId={userId} role={{ ...role, id, isOpen: true }} known={known} />
        </DrawerButton>
        {hasReminder ? null : <RemindInAWeek pitchId={pitchId} variant="outline" />}
      </>
    );
  }
  // A company that shares its name cannot be matched to anybody.
  const places = known.companyKey ? placesOf(await getConfirmedProfile(userId)) : null;
  return (
    <>
      {hasReminder ? null : <RemindInAWeek pitchId={pitchId} />}
      {places ? (
        <AddPerson
          label={
            <span>
              Add someone<Said> you know there</Said>
            </span>
          }
          company={companyName}
          at={linkTo(companyName, places)?.place}
          places={places}
          size="md"
          variant="ghost"
        />
      ) : null}
    </>
  );
}

/** The step as this page shows it. When the thing to do is a card on this page, no button. */
function stepHere(step: NextStep, pitchId: number, companyName: string): ApplicationStep {
  const isHere = step.href === `/tracker/${pitchId}`;
  return {
    title: shownName(titleBeside(step.title, companyName)),
    when: step.when,
    action: isHere ? undefined : { label: step.action, href: step.href },
  };
}
