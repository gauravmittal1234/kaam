import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn, loadPlanPage } from '@/modules/plans';
import { YourPlan } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Your plan' };
export const dynamic = 'force-dynamic';

/** In this group for its real 404: until plans are open the page does not exist. */
export default async function PlansPage() {
  const user = await requirePageUser('candidate');
  if (!arePlansOn()) notFound();
  const now = new Date();
  return (
    <YourPlan
      audience="candidate"
      page={await loadPlanPage({ userId: user.id }, { now })}
      mode={paymentsMode()}
      now={now}
    />
  );
}
