import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Frame,
  Icon,
  PageHeader,
  Stack,
  type IconName,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaClock, writeMoment } from '@/lib/india-time';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import { getMatchReadiness, listMatches, type MatchList } from '@/modules/matching';
import { MatchRow, matchStyles } from '@/modules/matching/components';
import { listNextSteps, type NextStep } from '@/modules/next-steps';
import { FUNNEL_LINE, listTracker, STAGE_LABEL, type TrackerItem } from '@/modules/outreach';
import { getPitchIdsForRoles, isPitchDraftingOn, listPitches } from '@/modules/pitch';
import { StartPitchButton } from '@/modules/pitch/components';
import { findPrepIdForRole, isPrepOn } from '@/modules/prep';
import { getConfirmedProfile, getOnboardingState, getPreferences } from '@/modules/profile';
import styles from './home.module.css';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

const STEPS_SHOWN = 3;
const ROLES_SHOWN = 3;
/** Pages of matches looked through for ones with no pitch yet. */
const PAGES_READ = 3;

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
  const [matches, steps, tracker, interviews] = await Promise.all([
    readiness.status === 'ready' ? freshMatches(user.id, now) : null,
    listNextSteps(user.id, { now }),
    listTracker(user.id),
    listOwnInterviews(user.id, { now }),
  ]);
  const { funnel, total } = tracker;
  const prepare = isPrepOn() ? await toPrepare(user.id, tracker.items, steps) : null;
  const upcoming = interviews
    .filter((item) => item.status === 'booked' && item.startsAt && item.startsAt > now)
    .sort((a, b) => (a.startsAt as Date).getTime() - (b.startsAt as Date).getTime())
    .slice(0, 3);
  const stages = FUNNEL_LINE.filter((stage) => funnel[stage] > 0);
  const firstName = profile.fullName.split(' ')[0];

  return (
    <Frame
      kind="three"
      left={
        <Card className={styles.me}>
          <Avatar name={profile.fullName} size="xl" />
          <p className={styles.name}>{profile.fullName}</p>
          {profile.headline ? <p className={styles.headline}>{profile.headline}</p> : null}
          <ul>
            <li>
              <Link href="/profile">
                <Icon name="user" size="sm" /> Your profile
              </Link>
            </li>
            <li>
              <Link href="/preferences">
                <Icon name="sliders" size="sm" /> What you want
              </Link>
            </li>
            <li>
              <Link href="/matches?view=saved">
                <Icon name="bookmark" size="sm" /> Saved jobs
                {matches?.counts.saved ? <span>{matches.counts.saved}</span> : null}
              </Link>
            </li>
          </ul>
        </Card>
      }
      right={
        <>
          {upcoming.length > 0 ? (
            <Card data-testid="home-interviews">
              <CardHeader title="Coming interviews" />
              <CardBody>
                <ul className={styles.side}>
                  {upcoming.map((item) => (
                    <li key={item.id}>
                      <Link href={item.pitchId ? `/tracker/${item.pitchId}` : '/offers'}>
                        {item.companyName}
                      </Link>
                      <span>{writeMoment(item.startsAt as Date)}</span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          ) : null}
          <Card data-testid="home-funnel">
            <CardHeader title="Your applications" />
            <CardBody>
              {total === 0 ? (
                <p className={styles.quiet}>
                  Once you start a pitch for a job, you follow it here from draft to offer.
                </p>
              ) : (
                <ul className={styles.counts}>
                  {stages.map((stage) => (
                    <li key={stage}>
                      <Link href={`/tracker?stage=${stage}`}>
                        {STAGE_LABEL[stage]}
                        <b className="num">{funnel[stage]}</b>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </>
      }
    >
      <PageHeader title={`${greeting(now)}, ${firstName}`} />
      <NextForYou
        steps={steps}
        fallback={
          <Suggestion
            match={matches?.fresh.find((item) => item.isCompanyReviewed) ?? null}
            hasMatches={matches !== null && matches.counts.fits > 0}
            isReady={matches !== null}
          />
        }
        foot={isPrepOn() ? <PrepareLine pitchId={prepare} interviews={interviews} /> : null}
      />
      <Card>
        <CardHeader
          title="Jobs for you"
          subtitle={
            matches
              ? `${matches.counts.fits.toLocaleString('en-IN')} open ${matches.counts.fits === 1 ? 'role fits' : 'roles fit'} your preferences`
              : undefined
          }
          actions={
            matches && matches.counts.fits > 0 ? (
              <ButtonLink href="/matches" variant="ghost" size="sm">
                See all
              </ButtonLink>
            ) : undefined
          }
        />
        {!matches ? (
          <EmptyState
            icon="briefcase"
            title={
              readiness.status === 'no_sync' ? 'No roles have been read yet' : 'Finding your jobs'
            }
            action={<ButtonLink href="/matches">Open Jobs</ButtonLink>}
          >
            {readiness.status === 'no_sync'
              ? 'Roles come from companies’ public job boards. None has been read so far.'
              : 'Open roles are being compared with your profile. This usually takes under a minute.'}
          </EmptyState>
        ) : matches.fresh.length === 0 && matches.counts.fits > 0 ? (
          <EmptyState
            icon="briefcase"
            title="You have pitched for your best matches"
            action={<ButtonLink href="/matches">See all jobs</ButtonLink>}
          >
            New roles show here as companies post them.
          </EmptyState>
        ) : matches.fresh.length === 0 ? (
          <EmptyState
            icon="briefcase"
            title="No open role fits your preferences right now"
            action={
              <ButtonLink href="/matches?view=outside">
                See roles outside your preferences
              </ButtonLink>
            }
          >
            {matches.counts.outside.toLocaleString('en-IN')} open roles miss something you asked
            for.
          </EmptyState>
        ) : (
          <ol className={matchStyles.list} aria-label="Your best matches">
            {matches.fresh.slice(0, ROLES_SHOWN).map((item) => (
              <MatchRow key={item.roleId} item={item} now={now} brief />
            ))}
          </ol>
        )}
      </Card>
    </Frame>
  );
}

/** The best matches with no pitch yet, best first, and the counts over all of them. */
async function freshMatches(
  userId: number,
  now: Date,
): Promise<{ counts: MatchList['counts']; fresh: MatchList['items'] }> {
  const fresh: MatchList['items'] = [];
  let list = await listMatches(userId, {}, { now });
  for (let page = 1; ; page += 1) {
    const pitched = await getPitchIdsForRoles(
      userId,
      list.items.map((item) => item.roleId),
    );
    fresh.push(...list.items.filter((item) => !pitched.has(item.roleId)));
    const isEnough = fresh.length >= ROLES_SHOWN && fresh.some((item) => item.isCompanyReviewed);
    if (isEnough || page >= Math.min(list.pageCount, PAGES_READ)) break;
    list = await listMatches(userId, { page: page + 1 }, { now });
  }
  return { counts: list.counts, fresh };
}

/** An application at an interview with nothing prepared for it, unless a step says so already. */
async function toPrepare(
  userId: number,
  items: TrackerItem[],
  steps: NextStep[],
): Promise<number | null> {
  const interviewing = items.filter(
    (item) =>
      item.stage === 'interview' &&
      !steps.some((step) => step.pitchId === item.pitchId && step.href.startsWith('/prep')),
  );
  if (interviewing.length === 0) return null;
  const roleOf = new Map((await listPitches(userId)).map((pitch) => [pitch.id, pitch.roleId]));
  for (const item of interviewing) {
    const roleId = roleOf.get(item.pitchId);
    if (roleId && (await findPrepIdForRole(userId, roleId)) === null) return item.pitchId;
  }
  return null;
}

/** At the foot of the panel. Loud only when an interview has nothing prepared for it. */
function PrepareLine({
  pitchId,
  interviews,
}: {
  pitchId: number | null;
  interviews: OwnInterview[];
}) {
  if (pitchId === null) {
    return (
      <p className={styles.foot}>
        <Link href="/prep">Interview preparation</Link>
      </p>
    );
  }
  const booked = interviews.find((item) => item.pitchId === pitchId && item.status === 'booked');
  return (
    <p className={styles.foot} data-testid="prepare-line">
      <span>Interview coming up?</span>{' '}
      <Link href={booked ? `/prep/new?interview=${booked.id}` : `/tracker/${pitchId}`}>
        Prepare
      </Link>
    </p>
  );
}

/** With nothing waiting: the best job they have not pitched for, or the way to one. */
function Suggestion({
  match,
  hasMatches,
  isReady,
}: {
  match: MatchList['items'][number] | null;
  hasMatches: boolean;
  isReady: boolean;
}) {
  if (match) {
    return (
      <Line
        icon="star"
        title="Pitch your best match"
        about={
          <>
            <Link href={`/matches/${match.roleId}`}>{match.title}</Link> · {match.companyName}
          </>
        }
        action={
          isPitchDraftingOn() ? (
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
          )
        }
      />
    );
  }
  if (!isReady || hasMatches) {
    return (
      <Line
        icon="briefcase"
        title={isReady ? 'Look through your other jobs' : 'Your jobs are on their way'}
        about={
          isReady
            ? 'You have pitched for the best ones you can pitch for now.'
            : 'Open roles are being compared with your profile.'
        }
        action={
          <ButtonLink href="/matches" variant="primary">
            Open Jobs
          </ButtonLink>
        }
      />
    );
  }
  return (
    <Line
      icon="sliders"
      title="Widen what you want"
      about="No open role fits your preferences right now. More places or titles bring more jobs."
      action={
        <ButtonLink href="/preferences" variant="primary">
          Change your preferences
        </ButtonLink>
      }
    />
  );
}

function Line({
  icon,
  title,
  about,
  when = null,
  isUrgent = false,
  action,
}: {
  icon: IconName;
  title: string;
  about: ReactNode;
  when?: string | null;
  isUrgent?: boolean;
  action: ReactNode;
}) {
  return (
    <li data-urgent={isUrgent || undefined}>
      <span className={styles.stepIcon}>
        <Icon name={icon} />
      </span>
      <div>
        <p className={styles.stepTitle}>{title}</p>
        <p className={styles.stepAbout}>{about}</p>
        {when ? <p className={styles.stepWhen}>{when}</p> : null}
      </div>
      <div className={styles.stepAction}>{action}</div>
    </li>
  );
}

/**
 * What waits for the person, most pressing first, and never nothing. The one strong block
 * on the page: the first line has the page's main button.
 */
function NextForYou({
  steps,
  fallback,
  foot,
}: {
  steps: NextStep[];
  /** One line for when nothing waits. */
  fallback: ReactNode;
  foot: ReactNode;
}) {
  const more = steps.length - STEPS_SHOWN;
  return (
    <section className={styles.panel} data-testid="next-steps" aria-labelledby="next-title">
      <div className={styles.panelHead}>
        <h2 id="next-title">Next for you</h2>
        {more > 0 ? <Link href="/tracker">{more} more</Link> : null}
      </div>
      <ul className={styles.steps}>
        {steps.length === 0
          ? fallback
          : steps.slice(0, STEPS_SHOWN).map((step, index) => (
              <Line
                key={step.key}
                icon={step.icon}
                title={step.title}
                about={step.about}
                when={step.when}
                isUrgent={step.isUrgent}
                action={
                  <ButtonLink
                    href={step.href}
                    size={index === 0 ? 'md' : 'sm'}
                    variant={index === 0 ? 'primary' : 'outline'}
                  >
                    {step.action}
                    <span className="visually-hidden">: {step.about}</span>
                  </ButtonLink>
                }
              />
            ))}
      </ul>
      {foot}
    </section>
  );
}

/** Before there is a profile and preferences, Home is the way to them and nothing else. */
function FirstRun({ name, hasStarted }: { name: string | null; hasStarted: boolean }) {
  const steps = [
    {
      title: 'Add your resume',
      text: 'We read it into a profile. You check every line before anything is used.',
      href: '/onboarding',
      action: hasStarted ? 'Continue' : 'Add your resume',
      isDone: name !== null,
    },
    {
      title: 'Say what you want',
      text: 'The roles, places and pay you would consider. Your pay is never shown to a company.',
      href: '/preferences',
      action: 'Set your preferences',
      isDone: false,
    },
    {
      title: 'See the jobs that fit',
      text: 'Open roles from company job boards, each with the reasons it fits you.',
      href: '/matches',
      action: 'See jobs',
      isDone: false,
    },
  ];
  const current = name === null ? 0 : 1;
  return (
    <Frame kind="single">
      <PageHeader
        title={name ? `Welcome, ${name}` : 'Welcome to Rolish'}
        subtitle={
          name
            ? 'Your profile is confirmed. One step left before we look for jobs.'
            : 'Two short steps, about five minutes, and then we look for jobs that fit you.'
        }
      />
      <Stack>
        <Card>
          <ol className={styles.setup}>
            {steps.map((step, index) => (
              <li
                key={step.href}
                aria-current={index === current ? 'step' : undefined}
                data-done={step.isDone || undefined}
              >
                <span className={styles.number}>
                  {step.isDone ? <Icon name="check" size="sm" /> : index + 1}
                </span>
                <div>
                  <h2>{step.title}</h2>
                  <p>{step.text}</p>
                  {index === current ? (
                    <ButtonLink href={step.href} variant="primary">
                      {step.action}
                    </ButtonLink>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </Stack>
    </Frame>
  );
}
