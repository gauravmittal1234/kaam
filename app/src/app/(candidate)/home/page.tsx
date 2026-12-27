import type { Metadata } from 'next';
import Link from 'next/link';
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
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaClock, writeMoment } from '@/lib/india-time';
import { listOwnInterviews } from '@/modules/interviews';
import { getMatchReadiness, listMatches } from '@/modules/matching';
import { MatchRow, matchStyles } from '@/modules/matching/components';
import { listNextSteps, type NextStep } from '@/modules/next-steps';
import { FUNNEL_LINE, getFunnel, STAGE_LABEL } from '@/modules/outreach';
import { getConfirmedProfile, getOnboardingState, getPreferences } from '@/modules/profile';
import styles from './home.module.css';

export const metadata: Metadata = { title: 'Home' };
export const dynamic = 'force-dynamic';

const STEPS_SHOWN = 3;
const ROLES_SHOWN = 5;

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
  const [matches, steps, { funnel, total }, interviews] = await Promise.all([
    readiness.status === 'ready' ? listMatches(user.id, {}, { now }) : null,
    listNextSteps(user.id, { now }),
    getFunnel(user.id),
    listOwnInterviews(user.id, { now }),
  ]);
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
      {steps.length > 0 ? <NextForYou steps={steps} /> : null}
      <Card>
        <CardHeader
          title="Jobs for you"
          subtitle={
            matches
              ? `${matches.counts.fits.toLocaleString('en-IN')} open ${matches.counts.fits === 1 ? 'role fits' : 'roles fit'} your preferences`
              : undefined
          }
          actions={
            matches && matches.items.length > 0 ? (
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
        ) : matches.items.length === 0 ? (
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
            {matches.items.slice(0, ROLES_SHOWN).map((item) => (
              <MatchRow key={item.roleId} item={item} now={now} brief />
            ))}
          </ol>
        )}
      </Card>
    </Frame>
  );
}

/** What waits for the person, most pressing first. The first one is the page's main button. */
function NextForYou({ steps }: { steps: NextStep[] }) {
  const more = steps.length - STEPS_SHOWN;
  return (
    <Card data-testid="next-steps">
      <CardHeader
        title="Next for you"
        actions={
          more > 0 ? (
            <ButtonLink href="/tracker" variant="ghost" size="sm">
              {more} more
            </ButtonLink>
          ) : undefined
        }
      />
      <ul className={styles.steps}>
        {steps.slice(0, STEPS_SHOWN).map((step, index) => (
          <li key={step.key} data-urgent={step.isUrgent || undefined}>
            <span className={styles.stepIcon}>
              <Icon name={step.icon} />
            </span>
            <div>
              <p className={styles.stepTitle}>{step.title}</p>
              <p className={styles.stepAbout}>{step.about}</p>
              {step.when ? <p className={styles.stepWhen}>{step.when}</p> : null}
            </div>
            <ButtonLink href={step.href} size="sm" variant={index === 0 ? 'primary' : 'outline'}>
              {step.action}
              <span className="visually-hidden">: {step.about}</span>
            </ButtonLink>
          </li>
        ))}
      </ul>
    </Card>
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
