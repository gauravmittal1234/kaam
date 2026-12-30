import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { isAppError } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { getPageForPitch } from '@/modules/fit';
import { MakePageButton } from '@/modules/fit/components';
import { DoorsLink } from '@/modules/doors/components/DoorsLink';
import { getCompanyLogos } from '@/modules/companies';
import { canReceiveOnRolish, getApplyPreview, mapAppliedPitches } from '@/modules/hiring';
import { AlsoOnRolishNotice } from '@/modules/hiring/components';
import { listConnectionsAtCompany } from '@/modules/network';
import { KnownPeopleCard } from '@/modules/network/components';
import { getTrackerPitch, mailState, tooSoonFor } from '@/modules/outreach';
import {
  ApplyOnTheirPage,
  OwnWayCard,
  SendButton,
  SendByHand,
  SendStatus,
} from '@/modules/outreach/components';
import { getPayView } from '@/modules/pay';
import { PayCard } from '@/modules/pay/components';
import { listConnections } from '@/modules/assistant';
import {
  getOwnBrief,
  getOwnProblems,
  getPitch,
  mayRolishTakeOver,
  type PitchView,
  type RecipientView,
} from '@/modules/pitch';
import { KNOWN_PEOPLE_ID, OwnWriting, PitchReview } from '@/modules/pitch/components';
import { isReadyForOwnAi, laterText, recipientName } from '@/modules/pitch/format';
import { uncheckedText } from '@/modules/pitch/types';
import { getPitchRoute } from '@/modules/pitch-routes';
import { nextPitchHref } from '@/app/(candidate)/fresh-matches';
import { ApplyButton } from './ApplySheet';
import { askedQuestions } from './asked-questions';
import { shareStart } from './share-start';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getPitch(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).pitchId);
  return { title: own ? 'Pitch' : 'Pitch not found' };
}

const sendTo = (recipient: RecipientView) => ({
  name: recipientName(recipient),
  email: recipient.email ?? '',
  isUnverified: recipient.emailSource === 'finder' && !recipient.isEmailVerified,
});

/** The brief to hand to the person's own AI, and what was refused in its last draft. */
async function ownWritingFor(userId: number, pitch: PitchView) {
  // Text only, never a thrown page: a company put on hold meanwhile has no brief.
  const brief = await getOwnBrief(userId, pitch.id).catch((error: unknown) => {
    if (isAppError(error) && error.code !== 'internal') return error.message;
    throw error;
  });
  if (typeof brief === 'string') return <p role="alert">{brief}</p>;
  const [held, connections, canRolish] = await Promise.all([
    getOwnProblems(userId, pitch.id),
    listConnections(userId),
    mayRolishTakeOver(userId, pitch.id),
  ]);
  const { sources } = brief.brief;
  return (
    <OwnWriting
      pitchId={pitch.id}
      companyName={pitch.company.name}
      brief={brief.text}
      pageCount={sources.filter((source) => source.url !== null).length}
      hasPost={!pitch.role.isDirect}
      problems={held?.problems ?? []}
      heldAt={held?.updatedAt.getTime() ?? null}
      apps={[...new Set(connections.filter((one) => one.canDraft).map((one) => one.name))]}
      isReadOnly={connections.length > 0}
      canRolish={canRolish}
      hasEarlier={pitch.documents !== null}
    />
  );
}

/** From here on the first email is with the mailbox: the pitch cannot be changed. */
const SENDING = ['queued', 'sending', 'sent'];

export default async function PitchPage({ params }: { params: Promise<{ pitchId: string }> }) {
  const user = await requirePageUser('candidate');
  const pitch = await loadOwn((await params).pitchId);
  if (!pitch) notFound();
  // They applied on another site and wrote nothing here: its page is the application.
  if (pitch.status === 'applied') redirect(`/tracker/${pitch.id}`);
  // Sending belongs to outreach: what became of it, and the button for it, are handed in.
  const outreach = pitch.status === 'approved' ? await getTrackerPitch(user.id, pitch.id) : null;
  const appliedAt = (await mapAppliedPitches(user.id)).get(pitch.id)?.at ?? null;
  // The caller's own connections at this company, for a note they send on LinkedIn themselves.
  const mail = await mailState(user.id);
  const jobPage = await getPageForPitch(user.id, pitch.id);
  const jobPageLink = jobPage ? (
    <MakePageButton roleId={jobPage.roleId} pageId={jobPage.id} variant="quiet" />
  ) : null;
  const known = await listConnectionsAtCompany(user.id, pitch.company.id);
  const pay = await getPayView(user.id, pitch.role.id);
  const logos = await getCompanyLogos([pitch.company.id]);
  const first = outreach?.first;
  const isSending = first ? first.isInDoubt || SENDING.includes(first.status) : false;
  const hasGone = pitch.sentAt !== null || pitch.selfSent !== null || appliedAt !== null;
  const now = new Date();
  const hasDraft = pitch.documents !== null && pitch.status !== 'drafting';
  // A role posted here takes the pitch on Rolish itself: that way comes first.
  const isWaiting = !hasGone && !isSending && pitch.documents !== null;
  const route = isWaiting && !pitch.role.isDirect ? await getApplyPreview(user.id, pitch.id) : null;
  const isChecking = pitch.checkStatus === 'running';
  const unchecked = uncheckedText(pitch.counts.notChecked, pitch.counts.flagged);
  const share = route?.isRouteOpen || isWaiting ? await shareStart(user.id) : null;
  const questions = route?.isRouteOpen ? await askedQuestions(user.id, pitch.role) : [];
  const apply =
    route?.isRouteOpen && share
      ? {
          blockers: route.blockers,
          act: (
            <ApplyButton
              pitchId={pitch.id}
              fingerprint={route.fingerprint}
              companyName={route.companyName}
              companyDomain={route.companyDomain}
              isCompanyReviewed={route.isCompanyReviewed}
              hasVoiceIntro={route.includesVoiceIntro}
              share={share}
              questions={questions}
              unchecked={unchecked}
              isChecking={isChecking}
            />
          ),
        }
      : null;
  const tooSoon =
    isWaiting && !pitch.company.isOnHold
      ? await tooSoonFor(
          { userId: user.id, pitchId: pitch.id },
          [pitch.plan.to?.email, pitch.plan.cc?.email].filter((email) => !!email) as string[],
          { now },
        )
      : null;
  // With nobody to write to today, the way on is the page the company gives for this job.
  const email = pitch.documents?.email;
  const isStuck =
    isWaiting && !apply && !pitch.company.isOnHold && (tooSoon !== null || !pitch.plan.to);
  const applyUrl = isStuck
    ? ((await getPitchRoute(user.id, pitch.role.id, { now }))?.applyUrl ?? null)
    : null;
  const { fingerprint, blockers } = pitch.approval;
  const { to, cc } = pitch.plan;
  const canSend = isWaiting && !tooSoon && blockers.length === 0;
  // Said before it goes: a sent pitch also appears for the company's verified hiring team on
  // Rolish. Never for a job only the candidate sees: the company has no such role here.
  const isAlsoOnRolish =
    canSend && !pitch.role.isPrivate ? await canReceiveOnRolish(pitch.company.id) : false;
  return (
    <PitchReview
      pitch={pitch}
      logo={logos.get(pitch.company.id)}
      fromEmail={mail.state === 'not_connected' ? null : (mail.address ?? user.email)}
      isByHand={mail.state === 'off'}
      now={now}
      appliedAt={appliedAt}
      apply={apply}
      tooSoon={tooSoon}
      applyOnPage={
        applyUrl && email ? (
          <ApplyOnTheirPage
            pitchId={pitch.id}
            companyName={pitch.company.name}
            url={applyUrl}
            text={[email.title, email.body].filter(Boolean).join('\n\n')}
            today={indiaDate(now)}
            notChecked={pitch.counts.notChecked}
            flagged={pitch.counts.flagged}
          />
        ) : null
      }
      isSending={isSending}
      ownWriting={isReadyForOwnAi(pitch) ? await ownWritingFor(user.id, pitch) : null}
      // Before it goes, the page as it will be. Once it has gone, what its sender was told then.
      areSourcesShown={hasGone || isSending ? (outreach?.page?.areSourcesShown ?? false) : true}
      hasFailed={first?.status === 'failed'}
      sendSlot={
        outreach && (isSending || pitch.sentAt || first?.status === 'failed') ? (
          <SendStatus
            pitchId={pitch.id}
            mail={mail}
            first={outreach.first}
            sentAt={pitch.sentAt}
            since={outreach}
            nextHref={pitch.sentAt ? await nextPitchHref(user.id, now) : null}
            now={now}
          />
        ) : null
      }
      sendAct={
        canSend && mail.state === 'off' && to?.email && email ? (
          <SendByHand
            pitchId={pitch.id}
            to={sendTo(to)}
            cc={cc?.email ? sendTo(cc) : null}
            email={{ subject: email.title ?? '', body: email.body }}
            today={indiaDate(now)}
            unchecked={unchecked}
            isSecond={apply !== null}
            isChecking={isChecking}
          />
        ) : canSend && fingerprint && to ? (
          <SendButton
            pitchId={pitch.id}
            to={sendTo(to)}
            cc={cc && sendTo(cc)}
            mail={mail}
            isDevMailbox={getConfig().adapters.mail === 'dev'}
            fingerprint={fingerprint}
            followUps={laterText(pitch.plan, now)}
            unchecked={unchecked}
            hasVoiceIntro={pitch.voice.isIncluded}
            rolishNotice={
              isAlsoOnRolish ? (
                <AlsoOnRolishNotice
                  companyName={pitch.company.name}
                  hasVoiceIntro={pitch.voice.isIncluded}
                />
              ) : null
            }
            share={
              isAlsoOnRolish && share ? { companyName: pitch.company.name, start: share } : null
            }
            isSecond={apply !== null}
            isChecking={isChecking}
          />
        ) : null
      }
      ownWay={
        hasGone || isSending ? (
          <>
            <DoorsLink pitchId={pitch.id} />
            {jobPageLink}
          </>
        ) : (
          <OwnWayCard
            pitchId={pitch.id}
            canMark={hasDraft}
            today={indiaDate(now)}
            notChecked={pitch.counts.notChecked}
            flagged={pitch.counts.flagged}
          >
            {hasDraft ? <DoorsLink pitchId={pitch.id} /> : null}
            {jobPageLink}
          </OwnWayCard>
        )
      }
      aside={
        pay ? (
          // The drawer it stands in has the title.
          <PayCard view={pay} title={null} />
        ) : null
      }
      known={known}
      below={
        known.total > 0 ? (
          <div id={KNOWN_PEOPLE_ID}>
            <KnownPeopleCard
              companyId={pitch.company.id}
              companyName={pitch.company.name}
              total={known.total}
              people={known.people}
              role={{ title: pitch.role.title, companyName: pitch.company.name }}
            />
          </div>
        ) : null
      }
    />
  );
}
