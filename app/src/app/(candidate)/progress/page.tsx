import type { Metadata } from 'next';
import { PageHeader, Stack, TipSlot } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { getCompanyLogos } from '@/modules/companies';
import { getFunnelView } from '@/modules/funnel';
import { Plan, SharePicture } from '@/modules/funnel/components';
import { WEEKS_SHOWN } from '@/modules/funnel/rates';
import { STEPS, type Step } from '@/modules/funnel/targets';
import { calendarWeeks, streakOf } from '@/modules/funnel/weeks';
import { stepActions } from '@/modules/funnel/words';
import { listNextSteps } from '@/modules/next-steps';
import { listTracker, stageNames } from '@/modules/outreach';
import { isPrepOn } from '@/modules/prep';

export const metadata: Metadata = { title: 'Your plan' };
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
  const days = view.applications.map((item) => item.day);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/tracker', label: 'Applications' }}
        title="Your plan"
        actions={
          <SharePicture
            counts={view.counts}
            streak={streakOf(days, now)}
            today={indiaDate(now)}
            name={user.displayName}
          />
        }
      />
      <TipSlot id="plan-goal" />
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
      />
    </Stack>
  );
}
