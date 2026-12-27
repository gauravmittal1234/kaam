import type { Metadata } from 'next';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getFunnelView } from '@/modules/funnel';
import { Plan } from '@/modules/funnel/components';
import { STEPS, type Step } from '@/modules/funnel/targets';
import { stepActions } from '@/modules/funnel/words';
import { listNextSteps } from '@/modules/next-steps';
import { isPrepOn } from '@/modules/prep';

export const metadata: Metadata = { title: 'Your plan' };
export const dynamic = 'force-dynamic';

const LISTED = 5;

export default async function ProgressPage() {
  const user = await requirePageUser('candidate');
  const now = new Date();
  const [view, waiting] = await Promise.all([
    getFunnelView(user.id, { now }),
    listNextSteps(user.id, { now }),
  ]);
  const lists = Object.fromEntries(
    STEPS.map((step) => [
      step,
      view.applications.filter((item) => item.steps.includes(step)).slice(0, LISTED),
    ]),
  ) as Record<Step, typeof view.applications>;
  return (
    <Stack>
      <PageHeader
        back={{ href: '/tracker', label: 'Applications' }}
        title="Your plan"
        subtitle="An offer comes from many applications moving at once. This is how yours are moving."
      />
      <Plan
        counts={view.counts}
        roleType={view.roleType}
        isRoleTypeKnown={view.isRoleTypeKnown}
        weeklyGoal={view.weeklyGoal}
        weeks={view.weeks}
        actions={stepActions(waiting, view.counts, { canPrepare: isPrepOn() })}
        lists={lists}
        unlinked={view.unlinked}
      />
    </Stack>
  );
}
