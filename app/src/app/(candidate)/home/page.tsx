import type { Metadata } from 'next';
import Link from 'next/link';
import { JobCardSkeleton } from '@/components/job-card';
import { ButtonLink, Card, EmptyState, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeNearMoment } from '@/lib/india-time';
import { shortRupees } from '@/lib/rupees';
import { shownName } from '@/lib/shown-name';
import { getApplyPulse } from '@/modules/apply';
import { ReadyStrip } from '@/modules/apply/components';
import { getCompanyLogos } from '@/modules/companies';
import { getFunnelView } from '@/modules/funnel';
import { FunnelGlance } from '@/modules/funnel/components';
import { getCandidateGuide, isFinished } from '@/modules/guide';
import { InThree, PathFinished, PathLine, PathView, TourPlace } from '@/modules/guide/components';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import { HowItWent, WeekAhead } from '@/modules/interviews/components';
import { daysFrom } from '@/modules/interviews/week';
import { listNewAtFollowed } from '@/modules/job-search';
import { FOLLOWED_SHOWN, FollowedNews } from '@/modules/job-search/components';
import { getMatchReadiness, scoreNow, type MatchList } from '@/modules/matching';
import {
  JobsRail,
  JobsUpdating,
  MatchActionsProvider,
  MatchRow,
} from '@/modules/matching/components';
import { countSteps, isDraft, listNextSteps, quietLine, type NextStep } from '@/modules/next-steps';
import { StateWords, TodayList, type Move } from '@/modules/next-steps/components';
import { MOVES_SHOWN } from '@/modules/next-steps/shown';
import { listOwnOffers, type OwnOffer } from '@/modules/offers';
import { breakdownOf } from '@/modules/offers/types';
import { listTracker, mailState, type TrackerItem } from '@/modules/outreach';
import { isPitchDraftingOn, listPitches } from '@/modules/pitch';
import { canStartToday } from '@/modules/pitch-routes';
import { StartPitchButton } from '@/modules/pitch/components';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { CLOSE_JOBS_HREF, CloseJobs } from '../CloseJobs';
import { freshMatches } from '../fresh-matches';
import { marksOf } from '../offers/marks';
import { candidatePanels, linkOfStep, setUpPanels } from './path-panels';
import styles from './home.module.css';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

/** With fewer than this waiting, one is suggested. */
const MOVES_WANTED = 3;
const JOBS_ON_HOME = 4;

export default async function CandidateHomePage() {
  const user = await requirePageUser('candidate');
  const [profile, preferences] = await Promise.all([
    getConfirmedProfile(user.id),
    getPreferences(user.id),
  ]);
  const isSetUp = profile !== null && preferences.isSaved;
  const guide = await getCandidateGuide(user.id, isSetUp);
  if (!isSetUp) {
    // Before there is a profile and preferences, Home is the way to them and nothing else.
    return guide ? (
      <Stack className={phone.sections}>
        <PathView path={guide.path} panels={setUpPanels(guide.facts)} canHide={false} />
        <TourPlace />
        <FunnelGlance view={await getFunnelView(user.id)} isWide />
        <div className={styles.inThree}>
          <InThree />
        </div>
      </Stack>
    ) : null;
  }

  const now = new Date();
  const readiness = await getMatchReadiness(user.id);
  const [matches, steps, tracker, interviews, offers, funnel, mail, followed, apply] =
    await Promise.all([
      readiness.status === 'ready' ? freshMatches(user.id, now) : null,
      listNextSteps(user.id, { now, withStanding: true }),
      listTracker(user.id),
      listOwnInterviews(user.id, { now }),
      listOwnOffers(user.id, { now }),
      getFunnelView(user.id, { now }),
      mailState(user.id),
      listNewAtFollowed(user.id, { now }),
      getApplyPulse(user.id, now),
    ]);
  const prepare = isPrepOn() ? await toPrepare(user.id, tracker.items, steps) : null;
  const best = matches?.best ?? null;
  const followedFit = new Map(
    [
      ...(await scoreNow(
        user.id,
        followed.slice(0, FOLLOWED_SHOWN).map((job) => job.id),
      )),
    ].map(([id, verdict]) => [id, { state: 'new' as const, ...verdict }]),
  );
  const logos = await getCompanyLogos([
    ...(matches?.fresh.map((item) => item.companyId) ?? []),
    ...tracker.items.map((item) => item.companyId),
    ...followed.map((job) => job.companyId),
  ]);
  const isNoneFitting = matches !== null && matches.counts.fits === 0 && matches.counts.outside > 0;
  const suggested = suggestion({
    match: best,
    logo: best ? (logos.get(best.companyId) ?? null) : null,
    isFirst: steps.length === 0 && prepare === null,
    isOpen: best !== null && canStartToday(matches?.routes.get(best.roleId)),
    hasMatches: matches !== null && matches.counts.fits > 0,
    hasClose: isNoneFitting,
    isReady: matches !== null,
  });
  // The first pitch is a step of the path: it is not said a second time as something that waits.
  const isOnPath = (step: NextStep) =>
    guide?.facts.sent === 0 && /^(send|review|failed)-/.test(step.key);
  const pressing = steps.filter((step) => !isOnPath(step));
  const isPathOpen = guide !== null && !isFinished(guide.path) && pressing.length === 0 && !prepare;
  // An interview to get ready for is not under a draft: it stands right after what has a day.
  const dated = steps.filter((step) => /^(reconnect|offer|times|interview)-/.test(step.key));
  const others = steps.filter((step) => !dated.includes(step));
  const move = (step: NextStep, isFirst: boolean) => {
    const item = tracker.items.find((each) => each.pitchId === step.pitchId);
    // One that is on no application here says "role · company" itself.
    const name = item?.companyName ?? step.about.split(' · ').at(-1);
    const company =
      step.section === 'account' || !name
        ? null
        : { name, logo: item ? (logos.get(item.companyId) ?? null) : null };
    return moveOf(step, {
      company,
      role: item?.roleTitle ?? null,
      figure: figureOf(step, offers),
      isFirst,
    });
  };
  const moves: Move[] = [
    ...dated.map((step, place) => move(step, place === 0)),
    ...(prepare === null
      ? []
      : [
          prepareMove(prepare, {
            interviews,
            logo: logos.get(prepare.companyId) ?? null,
            isFirst: dated.length === 0,
          }),
        ]),
    ...others.map((step, place) =>
      move(step, place === 0 && dated.length === 0 && prepare === null),
    ),
  ];
  // Never an empty list: with room left, the best job to pitch for is on it too. The jobs that
  // come close have their own card below, so they are on the list only when it is empty.
  const isSuggested = moves.length < (isNoneFitting ? 1 : MOVES_WANTED);
  if (isSuggested) moves.push(suggested);
  // A job is offered once on the page: the one on the list is not among those below.
  const shown = (matches?.fresh ?? [])
    .filter((item) => isPathOpen || !isSuggested || item.roleId !== best?.roleId)
    .slice(0, JOBS_ON_HOME);
  const today = indiaDate(now);
  const ahead = interviews.filter((item) => item.status !== 'cancelled' && !item.hasStarted);
  const marks = marksOf(ahead, offers, today, (item) =>
    item.pitchId ? `/tracker/${item.pitchId}` : '/offers',
  );
  const week = daysFrom(today, 7);
  const isWeekShown = marks.some((mark) => week.includes(mark.day));
  /** What waits is shorter than the funnel beside it. */
  const isShort = moves.length < 3;
  const next = ahead
    .filter((item) => item.status === 'booked' && item.startsAt !== null)
    .sort((a, b) => (a.startsAt as Date).getTime() - (b.startsAt as Date).getTime())[0];
  // Said once: the list above says when it is, unless there was no room for it.
  const isNextListed = moves
    .slice(0, MOVES_SHOWN)
    .some((move) => next !== undefined && move.key === `interview-${next.id}`);
  const isNew = tracker.items.length === 0 && steps.length === 0;
  const isAlone = guide !== null && isPathOpen;
  const glance = (
    <FunnelGlance
      view={funnel}
      isWide={isAlone}
      next={
        next && !isNextListed
          ? {
              when: writeNearMoment(next.startsAt as Date, now),
              company: next.companyName,
              href: next.pitchId ? `/tracker/${next.pitchId}` : '/offers',
            }
          : null
      }
    />
  );

  return (
    <Stack className={phone.sections}>
      {/* The menu says where they are. The page opens with what to do. */}
      <h1 className="visually-hidden">Home</h1>
      {guide && isPathOpen ? (
        <PathView
          path={guide.path}
          panels={candidatePanels({
            facts: guide.facts,
            profile,
            email: user.email,
            suggested,
            best,
            logo: best ? (logos.get(best.companyId) ?? null) : null,
            draft: steps.find(isOnPath) ?? null,
            funnel,
            isGmailNeeded: mail.state === 'not_connected',
            isByHand: mail.state === 'off',
          })}
          canHide
        />
      ) : (
        <>
          {guide && isFinished(guide.path) ? (
            <PathFinished>From now on, what waits for you shows up here first.</PathFinished>
          ) : null}
          <div className={styles.top}>
            <div className={styles.first}>
              <TodayList moves={moves} waiting={countSteps(steps).applications} />
              {/* Beside the funnel there is room for it; with more waiting it goes across. */}
              {isWeekShown && isShort ? <WeekAhead today={today} marks={marks} /> : null}
              {isShort && !isWeekShown ? <ReadyStrip {...apply} /> : null}
            </div>
            {glance}
          </div>
          {isWeekShown && !isShort ? <WeekAhead today={today} marks={marks} /> : null}
          {guide && !isFinished(guide.path) ? (
            <PathLine path={guide.path} next={linkOfStep(guide.path)} />
          ) : null}
        </>
      )}
      {isAlone ? glance : null}
      {!isPathOpen && isShort && !isWeekShown ? null : <ReadyStrip {...apply} />}
      <FollowedNews jobs={followed} logos={logos} verdicts={followedFit} now={now} />
      <MatchActionsProvider>
        {readiness.status === 'ready' && readiness.isUpdating ? <JobsUpdating /> : null}
        {readiness.status === 'computing' ? (
          <JobsRail
            title="Finding your first jobs"
            about="Open roles are being compared with your profile. This usually takes under a minute."
            label="Jobs on their way"
            isWaiting
            isList
          >
            {[0, 1, 2].map((place) => (
              <li key={place}>
                <JobCardSkeleton count={1} />
              </li>
            ))}
          </JobsRail>
        ) : matches && shown.length > 0 ? (
          <JobsRail
            isList
            title={isNew ? 'Your first jobs' : 'Jobs for you'}
            about={
              <span className={phone.wide}>
                {matches.counts.fits.toLocaleString('en-IN')} open{' '}
                {matches.counts.fits === 1 ? 'role fits' : 'roles fit'} your preferences
              </span>
            }
            label="Your best matches"
            link={
              <ButtonLink href="/matches" size="sm" variant="tonal">
                See all
              </ButtonLink>
            }
          >
            {shown.map((item) => (
              <MatchRow
                key={item.roleId}
                brief
                item={item}
                now={now}
                logo={logos.get(item.companyId)}
                route={matches.routes.get(item.roleId)}
                isNew={matches.picked.has(item.roleId)}
              />
            ))}
          </JobsRail>
        ) : isNoneFitting ? (
          // What is suggested above leads to the same place: that button is the main one.
          <CloseJobs userId={user.id} now={now} isMain={false} />
        ) : isSuggested && best && !isPathOpen ? null : (
          <NoJobs counts={matches?.counts ?? null} />
        )}
      </MatchActionsProvider>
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
          text: 'New roles are read from company job boards through the day.',
          href: '/preferences',
          action: 'Edit preferences',
        };
  return (
    <Card data-edge>
      <EmptyState
        art="jobs"
        icon="briefcase"
        title={says.title}
        action={<ButtonLink href={says.href}>{says.action}</ButtonLink>}
      >
        <span className={phone.wide}>{says.text}</span>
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

const moveOf = (
  step: NextStep,
  extra: {
    company: Move['company'];
    /** The job of the application it belongs to. */
    role: string | null;
    figure: string | null;
    /** The first one on the list is the main thing to press on the page. */
    isFirst: boolean;
  },
): Move => ({
  key: step.key,
  icon: step.icon,
  // Three drafts that wait say the same: each is named by its job, and what to do comes under it.
  ...(isDraft(step) && extra.role && extra.company
    ? {
        title: extra.role,
        isJob: true,
        about: (
          <>
            {shownName(extra.company.name)} · <StateWords text={step.state ?? step.title} />
          </>
        ),
      }
    : { title: step.title, about: shownName(quietLine(step)) }),
  company: extra.company,
  when: [extra.figure, step.when].filter(Boolean).join(' · ') || null,
  isUrgent: step.isUrgent,
  isAsked: step.asksAbout !== undefined,
  action: step.asksAbout ? (
    <HowItWent
      interviewId={step.asksAbout}
      about={shownName(step.about)}
      hasApplication={step.pitchId !== null}
    />
  ) : (
    <ButtonLink href={step.href} variant={extra.isFirst ? 'primary' : 'outline'}>
      {step.action}
      <span className="visually-hidden">: {shownName(step.about)}</span>
    </ButtonLink>
  ),
});

/** The money an offer is about. */
function figureOf(step: NextStep, offers: OwnOffer[]): string | null {
  const id = /^offer-(\d+)$/.exec(step.key)?.[1];
  const offer = id ? offers.find((item) => item.id === Number(id)) : undefined;
  const total = offer ? breakdownOf(offer).total : null;
  if (!offer || !total) return null;
  const what = offer.engagement === 'full_time' ? 'first year on paper' : total.label.toLowerCase();
  return `${shortRupees(total.amount)}, ${what}`;
}

function prepareMove(
  item: TrackerItem,
  {
    interviews,
    logo,
    isFirst,
  }: { interviews: OwnInterview[]; logo: string | null; isFirst: boolean },
): Move {
  const booked = interviews.find(
    (interview) => interview.pitchId === item.pitchId && interview.status === 'booked',
  );
  const about = `${item.roleTitle} · ${shownName(item.companyName)}`;
  return {
    key: `prepare-${item.pitchId}`,
    icon: 'mic',
    title: 'Prepare for your interview',
    about,
    company: { name: item.companyName, logo },
    when: null,
    isUrgent: false,
    action: (
      <ButtonLink
        href={booked ? `/prep/new?interview=${booked.id}` : `/tracker/${item.pitchId}#prep`}
        variant={isFirst ? 'primary' : 'outline'}
      >
        Prepare<span className="visually-hidden">: {about}</span>
      </ButtonLink>
    ),
  };
}

/** With room on the list: the best job they have not pitched for, or the way to one. */
function suggestion({
  match,
  logo,
  isFirst,
  isOpen,
  hasMatches,
  hasClose,
  isReady,
}: {
  match: MatchList['items'][number] | null;
  logo: string | null;
  isFirst: boolean;
  /** A pitch for it can be used today. */
  isOpen: boolean;
  hasMatches: boolean;
  /** Nothing fits, and there are jobs that miss only something. */
  hasClose: boolean;
  isReady: boolean;
}): Move {
  const move = {
    key: 'suggestion',
    company: match ? { name: match.companyName, logo } : null,
    when: null,
    isUrgent: false,
  };
  const variant = isFirst ? 'primary' : 'outline';
  if (match) {
    return {
      ...move,
      icon: 'star',
      title: isOpen ? 'Pitch your best match' : 'Look at your best match',
      about: (
        <>
          <Link href={`/matches/${match.roleId}`}>{match.title}</Link> ·{' '}
          {shownName(match.companyName)}
        </>
      ),
      action:
        isOpen && isPitchDraftingOn() ? (
          <StartPitchButton
            roleId={match.roleId}
            roleTitle={match.title}
            pitchId={null}
            size="md"
            variant={variant}
          />
        ) : (
          <ButtonLink href={`/matches/${match.roleId}`} variant={variant}>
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
        <ButtonLink href={isReady ? '/matches' : '/profile'} variant={variant}>
          {isReady ? 'Open Jobs' : 'See your profile'}
        </ButtonLink>
      ),
    };
  }
  if (hasClose) {
    return {
      ...move,
      icon: 'briefcase',
      title: 'See the jobs that come close',
      about: 'None has everything you asked for. Adding one place can bring some in.',
      action: (
        <ButtonLink href={CLOSE_JOBS_HREF} variant={variant}>
          See what they miss
        </ButtonLink>
      ),
    };
  }
  return {
    ...move,
    icon: 'sliders',
    title: 'Widen your preferences',
    about: 'More places or titles bring more jobs.',
    action: (
      <ButtonLink href="/preferences" variant={variant}>
        Change your preferences
      </ButtonLink>
    ),
  };
}
