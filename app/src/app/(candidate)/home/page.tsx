import type { Metadata } from 'next';
import Link from 'next/link';
import { Fit, JobCard, JobCardSkeleton } from '@/components/job-card';
import { Badge, ButtonLink, Card, EmptyState, Icon, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaClock, indiaDate, writeDay } from '@/lib/india-time';
import { shortRupees } from '@/lib/rupees';
import { getCompanyLogos } from '@/modules/companies';
import { getFunnelView } from '@/modules/funnel';
import { FunnelCard } from '@/modules/funnel/components';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import { WeekAhead } from '@/modules/interviews/components';
import { clockWords } from '@/modules/interviews/week';
import { getMatchReadiness, type MatchList } from '@/modules/matching';
import {
  JobsRail,
  MatchActionsProvider,
  MatchRow,
  ReasonList,
} from '@/modules/matching/components';
import { listNextSteps, type NextStep } from '@/modules/next-steps';
import { MoveStack, type Move } from '@/modules/next-steps/components';
import { listOwnOffers, type OwnOffer } from '@/modules/offers';
import { breakdownOf } from '@/modules/offers/types';
import { listTracker, type TrackerItem } from '@/modules/outreach';
import { isPitchDraftingOn, listPitches } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { getConfirmedProfile, getOnboardingState, getPreferences } from '@/modules/profile';
import { freshMatches, ROLES_SHOWN } from '../fresh-matches';
import { marksOf } from '../offers/marks';
import styles from './home.module.css';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

/** With fewer than this waiting, one is suggested. */
const MOVES_WANTED = 3;

const greeting = (now: Date) => {
  const hour = Number(indiaClock(now).slice(11, 13));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export default async function CandidateHomePage() {
  const user = await requirePageUser('candidate');
  const [profile, preferences, onboarding] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
    getOnboardingState(user.id),
  ]);
  if (!profile || !preferences.isSaved) {
    return (
      <FirstRun
        name={profile?.fullName.split(' ')[0] ?? null}
        hasStarted={onboarding.stage !== 'start'}
      />
    );
  }

  const now = new Date();
  const readiness = await getMatchReadiness(user.id);
  const [matches, steps, tracker, interviews, offers, funnel] = await Promise.all([
    readiness.status === 'ready' ? freshMatches(user.id, now) : null,
    listNextSteps(user.id, { now }),
    listTracker(user.id),
    listOwnInterviews(user.id, { now }),
    listOwnOffers(user.id, { now }),
    getFunnelView(user.id, { now }),
  ]);
  const shown = matches?.fresh.slice(0, ROLES_SHOWN) ?? [];
  const logos = await getCompanyLogos(shown.map((item) => item.companyId));
  const prepare = isPrepOn() ? await toPrepare(user.id, tracker.items, steps) : null;
  const moves: Move[] = [
    ...steps.map((step) => ({ ...moveOf(step), figure: figureOf(step, offers, interviews) })),
    ...(prepare === null ? [] : [prepareMove(prepare, interviews)]),
  ];
  // Never an empty stack: with room left, the best job to pitch for is a move too.
  if (moves.length < MOVES_WANTED) {
    moves.push(
      suggestion({
        match: matches?.fresh.find((item) => item.isCompanyReviewed) ?? null,
        hasMatches: matches !== null && matches.counts.fits > 0,
        isReady: matches !== null,
      }),
    );
  }
  const today = indiaDate(now);
  const ahead = interviews.filter((item) => item.status !== 'cancelled' && !item.hasStarted);
  const marks = marksOf(ahead, offers, today, (item) =>
    item.pitchId ? `/tracker/${item.pitchId}` : '/offers',
  );
  const isNew = tracker.items.length === 0 && steps.length === 0;
  // Before anything is sent there is no week to show: the jobs come up in its place.
  const isQuiet = isNew && marks.length === 0;

  return (
    <Stack>
      <h1 className={styles.hello}>
        {greeting(now)}, {profile.fullName.split(' ')[0]}
      </h1>
      <div className={styles.top} data-alone={isQuiet || undefined}>
        <MoveStack moves={moves} />
        {isQuiet ? null : <WeekAhead today={today} marks={marks} />}
      </div>
      <MatchActionsProvider>
        {readiness.status === 'computing' ? (
          <JobsRail
            title="Finding your first jobs"
            about="Open roles are being compared with your profile. This usually takes under a minute."
            label="Jobs on their way"
            isWaiting
          >
            {[0, 1, 2].map((place) => (
              <li key={place}>
                <JobCardSkeleton count={1} />
              </li>
            ))}
          </JobsRail>
        ) : matches && shown.length > 0 ? (
          <JobsRail
            title={isNew ? 'Your first jobs' : 'Jobs for you'}
            about={`${matches.counts.fits.toLocaleString('en-IN')} open ${matches.counts.fits === 1 ? 'role fits' : 'roles fit'} your preferences`}
            label="Your best matches"
            link={
              <ButtonLink href="/matches" variant="ghost">
                See all
              </ButtonLink>
            }
          >
            {shown.map((item) => (
              <MatchRow key={item.roleId} item={item} now={now} logo={logos.get(item.companyId)} />
            ))}
          </JobsRail>
        ) : (
          <NoJobs counts={matches?.counts ?? null} />
        )}
      </MatchActionsProvider>
      <FunnelCard view={funnel} />
    </Stack>
  );
}

/** Nothing for the rail: why, and the one way on. */
function NoJobs({ counts }: { counts: MatchList['counts'] | null }) {
  const says = !counts
    ? {
        title: 'No roles have been read yet',
        text: 'Roles come from companies’ public job boards. None has been read so far.',
        href: '/matches',
        action: 'Open Jobs',
      }
    : counts.fits > 0
      ? {
          title: 'You have pitched for your best matches',
          text: 'New roles show here as companies post them.',
          href: '/matches',
          action: 'See all jobs',
        }
      : {
          title: 'No open role fits your preferences right now',
          text: `${counts.outside.toLocaleString('en-IN')} open roles miss something you asked for.`,
          href: '/matches?view=outside',
          action: 'See what they miss',
        };
  return (
    <Card>
      <EmptyState
        art="jobs"
        icon="briefcase"
        title={says.title}
        action={<ButtonLink href={says.href}>{says.action}</ButtonLink>}
      >
        {says.text}
      </EmptyState>
    </Card>
  );
}

/** An application at an interview with nothing prepared for it, unless a step says so already. */
async function toPrepare(
  userId: number,
  items: TrackerItem[],
  steps: NextStep[],
): Promise<TrackerItem | null> {
  const interviewing = items.filter(
    (item) =>
      item.stage === 'interview' &&
      !steps.some((step) => step.pitchId === item.pitchId && step.href.startsWith('/prep')),
  );
  if (interviewing.length === 0) return null;
  const roleOf = new Map((await listPitches(userId)).map((pitch) => [pitch.id, pitch.roleId]));
  for (const item of interviewing) {
    const roleId = roleOf.get(item.pitchId);
    if (roleId && (await findPrepIdForRole(userId, roleId)) === null) return item;
  }
  return null;
}

const moveOf = (step: NextStep): Move => ({
  key: step.key,
  icon: step.icon,
  title: step.title,
  about: step.about,
  who: step.about.split(' · ').at(-1) ?? null,
  when: step.when,
  isUrgent: step.isUrgent,
  action: (
    <ButtonLink href={step.href} variant="primary">
      {step.action}
      <span className="visually-hidden">: {step.about}</span>
    </ButtonLink>
  ),
});

/** What a step is about, as a figure: the money offered, or the hour that is booked. */
function figureOf(step: NextStep, offers: OwnOffer[], interviews: OwnInterview[]): Move['figure'] {
  const [, kind, id] = /^(offer|interview)-(\d+)$/.exec(step.key) ?? [];
  if (kind === 'offer') {
    const offer = offers.find((item) => item.id === Number(id));
    const total = offer ? breakdownOf(offer).total : null;
    if (offer && total) {
      const isYear = offer.engagement === 'full_time';
      return {
        value: shortRupees(total.amount),
        label: isYear ? 'First year on paper' : total.label,
      };
    }
  }
  const startsAt =
    kind === 'interview' ? interviews.find((item) => item.id === Number(id))?.startsAt : null;
  if (!startsAt) return undefined;
  const clock = indiaClock(startsAt);
  return { value: clockWords(clock.slice(11, 16)), label: writeDay(clock.slice(0, 10)) };
}

function prepareMove(item: TrackerItem, interviews: OwnInterview[]): Move {
  const booked = interviews.find(
    (interview) => interview.pitchId === item.pitchId && interview.status === 'booked',
  );
  return {
    key: `prepare-${item.pitchId}`,
    icon: 'mic',
    title: 'Prepare for your interview',
    about: `${item.roleTitle} · ${item.companyName}`,
    who: item.companyName,
    when: null,
    isUrgent: false,
    action: (
      <ButtonLink
        href={booked ? `/prep/new?interview=${booked.id}` : `/tracker/${item.pitchId}`}
        variant="primary"
      >
        Prepare
      </ButtonLink>
    ),
  };
}

/** With room in the stack: the best job they have not pitched for, or the way to one. */
function suggestion({
  match,
  hasMatches,
  isReady,
}: {
  match: MatchList['items'][number] | null;
  hasMatches: boolean;
  isReady: boolean;
}): Move {
  const move = { key: 'suggestion', who: match?.companyName ?? null, when: null, isUrgent: false };
  if (match) {
    return {
      ...move,
      icon: 'star',
      title: 'Pitch your best match',
      about: (
        <>
          <Link href={`/matches/${match.roleId}`}>{match.title}</Link> · {match.companyName}
        </>
      ),
      action: isPitchDraftingOn() ? (
        <StartPitchButton
          roleId={match.roleId}
          roleTitle={match.title}
          pitchId={null}
          size="md"
          variant="primary"
        />
      ) : (
        <ButtonLink href={`/matches/${match.roleId}`} variant="primary">
          See the job
        </ButtonLink>
      ),
    };
  }
  if (!isReady || hasMatches) {
    return {
      ...move,
      icon: 'briefcase',
      title: isReady ? 'Look through your other jobs' : 'Your jobs are on their way',
      about: isReady
        ? 'You have pitched for the best ones you can pitch for now.'
        : 'Until they are here, see how your resume reads.',
      action: (
        <ButtonLink href={isReady ? '/matches' : '/profile'} variant="primary">
          {isReady ? 'Open Jobs' : 'See your profile'}
        </ButtonLink>
      ),
    };
  }
  return {
    ...move,
    icon: 'sliders',
    title: 'Widen what you want',
    about: 'More places or titles bring more jobs.',
    action: (
      <ButtonLink href="/preferences" variant="primary">
        Change your preferences
      </ButtonLink>
    ),
  };
}

/** Before there is a profile and preferences, Home is the way to them and nothing else. */
function FirstRun({ name, hasStarted }: { name: string | null; hasStarted: boolean }) {
  const isResumeDone = name !== null;
  const now = isResumeDone
    ? {
        title: 'Say what you want',
        text: 'Roles, places and pay. Your pay is never shown to a company.',
        href: '/preferences',
        action: 'Set your preferences',
      }
    : {
        title: 'Start with your resume',
        text: 'We read it into a profile, and you check every line before it is used.',
        href: '/onboarding',
        action: hasStarted ? 'Continue' : 'Add your resume',
      };
  const steps = ['Your resume', 'What you want', 'Your first jobs'];
  const at = isResumeDone ? 1 : 0;
  return (
    <div className={styles.first}>
      <div className={styles.firstMain}>
        <p className={styles.welcome}>{name ? `Welcome, ${name}` : 'Welcome to Rolish'}</p>
        <h1>{now.title}</h1>
        <p className={styles.firstText}>{now.text}</p>
        <ButtonLink href={now.href} variant="primary">
          {now.action}
        </ButtonLink>
        <ol className={styles.path} aria-label="Three steps to your first jobs">
          {steps.map((step, index) => (
            <li
              key={step}
              aria-current={index === at ? 'step' : undefined}
              data-done={index < at || undefined}
            >
              <span>{index < at ? <Icon name="check" size="sm" /> : index + 1}</span>
              {step}
              {index < at ? <span className="visually-hidden"> (done)</span> : null}
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.waiting}>
        <p>Your first three jobs land here, each with the reasons it was picked.</p>
        <Badge>An example</Badge>
        <JobCard
          as="div"
          level={null}
          company="A company you would like"
          title="Senior Product Manager"
          place="Bengaluru"
          detail="2d ago"
          pay={{ min: 4_500_000, max: 6_000_000, interval: 'year' }}
          fit={<Fit score={92} />}
          reasons={[
            <ReasonList
              key="skills"
              isBrief
              reasons={[{ kind: 'fit', dimension: 'skills', text: '5 of your skills' }]}
            />,
          ]}
        />
        <div className={styles.after}>
          <JobCardSkeleton count={1} />
        </div>
      </div>
    </div>
  );
}
