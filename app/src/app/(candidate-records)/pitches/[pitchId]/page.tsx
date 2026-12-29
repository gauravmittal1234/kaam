import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { indiaDate } from '@/lib/india-time';
import { getCompanyLogos } from '@/modules/companies';
import { canReceiveOnRolish, getApplyPreview, mapAppliedPitches } from '@/modules/hiring';
import { AlsoOnRolishNotice } from '@/modules/hiring/components';
import { listConnectionsAtCompany } from '@/modules/network';
import { KnownPeopleCard } from '@/modules/network/components';
import { getTrackerPitch, mailState, tooSoonFor } from '@/modules/outreach';
import {
  ApplyOnTheirPage,
  OwnWayCard,
  SendCard,
  uncheckedText,
} from '@/modules/outreach/components';
import { getPayView } from '@/modules/pay';
import { PayCard } from '@/modules/pay/components';
import { getPitch, PITCH_ON_HOLD, SIZE_BLOCKER } from '@/modules/pitch';
import { KNOWN_PEOPLE_ID, PitchReview } from '@/modules/pitch/components';
import { getPitchRoute } from '@/modules/pitch-routes';
import { nextPitchHref } from '@/app/(candidate)/fresh-matches';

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

/** From here on the first email is with the mailbox: the pitch cannot be changed. */
const SENDING = ['queued', 'sending', 'sent'];

export default async function PitchPage({ params }: { params: Promise<{ pitchId: string }> }) {
  const user = await requirePageUser('candidate');
  const pitch = await loadOwn((await params).pitchId);
  if (!pitch) notFound();
  // Sending follows approval, and belongs to outreach: it is handed in as a slot.
  const outreach = pitch.status === 'approved' ? await getTrackerPitch(user.id, pitch.id) : null;
  // Said before Send: a sent pitch also appears for the company's verified hiring team on Rolish.
  const alsoOnRolish =
    // Never for a job only the candidate sees: the company has no such role here.
    outreach && !pitch.sentAt && !pitch.role.isPrivate
      ? await canReceiveOnRolish(pitch.company.id)
      : false;
  const appliedAt = (await mapAppliedPitches(user.id)).get(pitch.id)?.at ?? null;
  // The caller's own connections at this company, for a note they send on LinkedIn themselves.
  const mail = await mailState(user.id);
  const known = await listConnectionsAtCompany(user.id, pitch.company.id);
  const pay = await getPayView(user.id, pitch.role.id);
  const logos = await getCompanyLogos([pitch.company.id]);
  const first = outreach?.first;
  const isSending = first ? first.isInDoubt || SENDING.includes(first.status) : false;
  const hasGone = pitch.sentAt !== null || pitch.selfSent !== null || appliedAt !== null;
  const now = new Date();
  // A role posted here takes the pitch on Rolish itself: that way comes first.
  const isWaiting = !hasGone && !isSending && pitch.documents !== null;
  const route = isWaiting && !pitch.role.isDirect ? await getApplyPreview(user.id, pitch.id) : null;
  const apply = route?.isRouteOpen ? { blockers: route.blockers } : null;
  const tooSoon =
    isWaiting && !pitch.company.isOnHold
      ? await tooSoonFor(
          { userId: user.id, pitchId: pitch.id },
          [pitch.plan?.to?.email, pitch.plan?.cc?.email].filter((email) => !!email) as string[],
          { now },
        )
      : null;
  // With nobody to write to today, the way on is the page the company gives for this job.
  const email = pitch.documents?.email;
  const isStuck =
    isWaiting &&
    !apply &&
    !pitch.company.isOnHold &&
    pitch.status === 'needs_review' &&
    (tooSoon !== null || (!pitch.plan?.to && !pitch.approval.blockers.includes(SIZE_BLOCKER)));
  const applyUrl = isStuck
    ? ((await getPitchRoute(user.id, pitch.role.id, { now }))?.applyUrl ?? null)
    : null;
  return (
    <PitchReview
      pitch={pitch}
      logo={logos.get(pitch.company.id)}
      fromEmail={mail.state === 'not_connected' ? null : (mail.address ?? user.email)}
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
            unchecked={uncheckedText(pitch.counts.notChecked, pitch.counts.flagged)}
          />
        ) : null
      }
      isSending={isSending}
      // Before it goes, the page as it will be. Once it has gone, what its sender was told then.
      areSourcesShown={hasGone || isSending ? (outreach?.page?.areSourcesShown ?? false) : true}
      sendSlot={
        outreach ? (
          <>
            {alsoOnRolish ? (
              <AlsoOnRolishNotice
                companyName={pitch.company.name}
                hasVoiceIntro={pitch.voice.isIncluded}
              />
            ) : null}
            <SendCard
              pitchId={pitch.id}
              mail={mail}
              isDevMailbox={getConfig().adapters.mail === 'dev'}
              first={outreach.first}
              sentAt={pitch.sentAt}
              hasVoiceIntro={pitch.voice.isIncluded}
              rolishNoticeShown={alsoOnRolish}
              holdText={pitch.company.isOnHold ? PITCH_ON_HOLD : (tooSoon?.text ?? null)}
              since={outreach}
              nextHref={pitch.sentAt ? await nextPitchHref(user.id, now) : null}
              now={now}
            />
          </>
        ) : null
      }
      ownWay={
        hasGone || isSending ? null : (
          <OwnWayCard
            pitchId={pitch.id}
            canMark={pitch.documents !== null && pitch.status !== 'drafting'}
            today={indiaDate(now)}
            notChecked={pitch.counts.notChecked}
            flagged={pitch.counts.flagged}
          />
        )
      }
      aside={
        pay ? (
          <PayCard
            view={pay}
            title={pitch.role.isDirect ? 'Pay for this work' : 'Pay for this role'}
          />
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
