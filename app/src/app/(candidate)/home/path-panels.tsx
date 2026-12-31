import type { ReactNode } from 'react';
import { ButtonLink, Short, Wide } from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import type { FunnelView } from '@/modules/funnel';
import { WEEKLY_GOAL } from '@/modules/funnel/rates';
import { paceOf, targetFor } from '@/modules/funnel/targets';
import type { CandidateFacts, GuidePath } from '@/modules/guide';
import {
  ExampleJobs,
  GoalPicker,
  LooksPicture,
  PathPanel,
  PitchPicture,
  SendPicture,
} from '@/modules/guide/components';
import type { MatchListItem } from '@/modules/matching/types';
import type { NextStep } from '@/modules/next-steps';
import type { Move } from '@/modules/next-steps/components';
import { setUpWords } from '../SetUpLink';

type Panels = Partial<Record<string, ReactNode>>;

const link = (href: string, words: string) => (
  <ButtonLink href={href} variant="primary">
    {words}
  </ButtonLink>
);

/** The two steps before there is anything else on Home. */
export function setUpPanels({ hasStarted }: CandidateFacts): Panels {
  return {
    resume: (
      <PathPanel
        isPageTitle
        title="Start with your resume"
        actions={link('/onboarding', setUpWords(hasStarted))}
        picture={<ExampleJobs />}
      >
        <Wide>We read it into a profile, and you</Wide>
        <Short>You</Short> check every line before it is used.
      </PathPanel>
    ),
    wants: (
      <PathPanel
        isPageTitle
        title="Set your preferences"
        actions={link('/preferences', 'Choose roles and places')}
        picture={<ExampleJobs />}
      >
        Roles, places and pay. Your pay is never shown to a company.
      </PathPanel>
    ),
  };
}

const GOALS = [WEEKLY_GOAL.usual, 10, 20];

/** The steps after that. Each says what it is for, and what happens next. */
export function candidatePanels({
  facts,
  profile,
  email,
  suggested,
  best,
  logo,
  draft,
  funnel,
  isGmailNeeded,
  isByHand,
}: {
  facts: CandidateFacts;
  profile: { fullName: string; headline: string | null };
  email: string;
  /** What Home would suggest: the best job, or why there is none to pitch for yet. */
  suggested: Move;
  best: MatchListItem | null;
  logo: string | null;
  /** Where the first pitch stands. Null: none, or it is still being written. */
  draft: NextStep | null;
  funnel: FunnelView;
  isGmailNeeded: boolean;
  /** Rolish sends nothing itself: it goes from their own email. */
  isByHand: boolean;
}): Panels {
  const target = targetFor(funnel.roleType, funnel.counts);
  const isApproved = draft?.key.startsWith('send-') ?? false;
  const company = shownName(draft?.about.split(' · ').at(-1) ?? 'The company');
  return {
    pick: (
      <PathPanel
        title={suggested.title}
        actions={
          <>
            {suggested.action}
            {best ? (
              <ButtonLink href="/matches" variant="ghost">
                Choose another job
              </ButtonLink>
            ) : null}
          </>
        }
        picture={best ? <PitchPicture match={best} logo={logo} /> : <ExampleJobs />}
      >
        {best ? (
          <>
            <Wide>We draft an email, a case study and a resume for this one job. </Wide>
            Nothing is sent until you say so.
          </>
        ) : (
          suggested.about
        )}
      </PathPanel>
    ),
    send: (
      <PathPanel
        title={draft?.title ?? 'Your pitch is being written'}
        actions={link(draft?.href ?? '/tracker', draft?.action ?? 'See how far it is')}
        picture={<SendPicture from={email} to={company} isApproved={isApproved} />}
      >
        {!draft ? (
          <>
            It takes a few minutes.
            <Wide> Then you read it, change what you like and send it.</Wide>
          </>
        ) : draft.key.startsWith('failed-') ? (
          'Nothing was sent. You can start it again.'
        ) : isApproved ? (
          isGmailNeeded ? (
            <>
              Connect Gmail once, so that it goes from your own address
              <Wide> and the answer shows here</Wide>.
            </>
          ) : (
            <>
              {isByHand ? 'It opens written in your own Gmail' : 'It goes when you press Send'}
              <Wide>{isByHand ? ', ready to send' : ', and the answer shows here'}</Wide>.
            </>
          )
        ) : (
          <>
            <Wide>Change any word you like. </Wide>
            Nothing goes until you approve it and press Send.
          </>
        )}
      </PathPanel>
    ),
    look: (
      <PathPanel
        note={facts.sent > 0 ? { icon: 'check', text: 'Your first pitch is out' } : undefined}
        title="Make your resume yours"
        actions={link('/resume', 'Open your resume')}
        picture={<LooksPicture name={profile.fullName} headline={profile.headline} />}
      >
        <Wide>Choose another look, hide a part, or put it on the web as one link to share.</Wide>
      </PathPanel>
    ),
    goal: (
      <PathPanel
        title="Set your weekly goal"
        picture={
          <GoalPicker
            usual={WEEKLY_GOAL.usual}
            options={GOALS.map((value) => ({
              value,
              leadsTo: paceOf(value, funnel.counts, target).interviews,
            }))}
          />
        }
      >
        <Wide>Pick a pace you can keep. You can change it any time.</Wide>
      </PathPanel>
    ),
  };
}

/** Where the path goes next, for when it is only a line. A pitch is among the moves above it. */
export function linkOfStep(path: GuidePath): { title: string; href: string } | null {
  switch (path.openId) {
    case 'look':
      return { title: 'Make your resume yours', href: '/resume' };
    case 'goal':
      return { title: 'Set your weekly goal', href: '/progress' };
    default:
      return null;
  }
}
