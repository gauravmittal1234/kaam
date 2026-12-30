import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, PageHeader, Stack, Tucked } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import { getCompanyLogos } from '@/modules/companies';
import { getFunnelView } from '@/modules/funnel';
import { NextJob, Plan, SharePicture } from '@/modules/funnel/components';
import { WEEKS_SHOWN } from '@/modules/funnel/rates';
import { STEPS, type Step } from '@/modules/funnel/targets';
import { calendarWeeks, streakOf } from '@/modules/funnel/weeks';
import { stepActions } from '@/modules/funnel/words';
import { getMatchReadiness } from '@/modules/matching';
import { listNextSteps, quietLine, type NextStep } from '@/modules/next-steps';
import { listTracker, stageNames, type TrackerItem } from '@/modules/outreach';
import { isPitchDraftingOn } from '@/modules/pitch';
import { canStartToday } from '@/modules/pitch-routes';
import { StartPitchButton } from '@/modules/pitch/components';
import { isPrepOn } from '@/modules/prep';
import { freshMatches } from '../fresh-matches';

export const metadata: Metadata = { title: 'Weekly goal' };
export const dynamic = 'force-dynamic';

const LISTED = 4;

export default async function ProgressPage() {
  const user = await requirePageUser('candidate');
  const now = new Date();
  const [view, waiting, tracker] = await Promise.all([
    getFunnelView(user.id, { now }),
    listNextSteps(user.id, { now }),
    listTracker(user.id),
  ]);
  const lists = Object.fromEntries(
    STEPS.map((step) => [
      step,
      view.applications.filter((item) => item.steps.includes(step)).slice(0, LISTED),
    ]),
  ) as Record<Step, typeof view.applications>;
  const shown = new Set(Object.values(lists).flatMap((list) => list.map((item) => item.pitchId)));
  const applications = tracker.items.filter((item) => shown.has(item.pitchId));
  const names = Object.fromEntries(
    applications.map((item) => [item.pitchId, stageNames(item).replied]),
  );
  const byCompany = await getCompanyLogos(applications.map((item) => item.companyId));
  const logos = Object.fromEntries(
    applications.flatMap((item) => {
      const logo = byCompany.get(item.companyId);
      return logo ? [[item.pitchId, logo]] : [];
    }),
  );
  const draft = waiting.find((step) => /^(send|review|failed)-/.test(step.key));
  const days = view.applications.map((item) => item.day);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/tracker', label: 'Applications' }}
        title="Weekly goal"
        actions={
          <Tucked label="More about your weekly goal">
            <SharePicture
              counts={view.counts}
              streak={streakOf(days, now)}
              today={indiaDate(now)}
              name={user.displayName}
            />
          </Tucked>
        }
      />
      <Plan
        counts={view.counts}
        roleType={view.roleType}
        isRoleTypeKnown={view.isRoleTypeKnown}
        weeklyGoal={view.weeklyGoal}
        calendar={calendarWeeks(days, now, WEEKS_SHOWN)}
        streak={streakOf(days, now)}
        today={indiaDate(now)}
        actions={stepActions(waiting, view.counts, { canPrepare: isPrepOn() })}
        lists={lists}
        unlinked={view.unlinked}
        stageNames={names}
        logos={logos}
        next={
          draft ? (
            <DraftFirst step={draft} items={tracker.items} />
          ) : (
            <BestJob userId={user.id} now={now} />
          )
        }
      />
    </Stack>
  );
}

/** A pitch already begun counts for this week sooner than a new one. */
async function DraftFirst({ step, items }: { step: NextStep; items: TrackerItem[] }) {
  const item = items.find((each) => each.pitchId === step.pitchId);
  const name = item?.companyName ?? step.about.split(' · ').at(-1);
  const logo = item ? (await getCompanyLogos([item.companyId])).get(item.companyId) : undefined;
  return (
    <NextJob
      company={name ? { name, logo: logo ?? null } : null}
      title={shownName(step.title)}
      about={shownName(quietLine(step))}
      action={
        <ButtonLink href={step.href} variant="primary">
          {step.action}
          <span className="visually-hidden">: {shownName(step.about)}</span>
        </ButtonLink>
      }
    />
  );
}

/** The best job with no pitch yet: the same one Home suggests. */
async function BestJob({ userId, now }: { userId: number; now: Date }) {
  const { status } = await getMatchReadiness(userId);
  const matches = status === 'ready' ? await freshMatches(userId, now) : null;
  const best = matches?.best;
  if (!best) {
    return (
      <NextJob
        company={null}
        title="Find the next job to pitch"
        about="Jobs that fit you are on the Jobs page."
        action={
          <ButtonLink href="/matches" variant="primary">
            Open Jobs
          </ButtonLink>
        }
      />
    );
  }
  // Nothing here promises a pitch that has nowhere to go today.
  const isOpen = canStartToday(matches?.routes.get(best.roleId));
  const logo = (await getCompanyLogos([best.companyId])).get(best.companyId) ?? null;
  return (
    <NextJob
      company={{ name: best.companyName, logo }}
      title={isOpen ? 'Pitch this one next' : 'Look at this one next'}
      about={
        <>
          <Link href={`/matches/${best.roleId}`}>{best.title}</Link> · {shownName(best.companyName)}
        </>
      }
      action={
        isOpen && isPitchDraftingOn() ? (
          <StartPitchButton
            roleId={best.roleId}
            roleTitle={best.title}
            pitchId={null}
            size="md"
            variant="primary"
          />
        ) : (
          <ButtonLink href={`/matches/${best.roleId}`} variant="primary">
            See the job
          </ButtonLink>
        )
      }
    />
  );
}
