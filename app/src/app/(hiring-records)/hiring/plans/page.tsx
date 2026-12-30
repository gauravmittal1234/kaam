import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { paymentsMode } from '@/lib/payments-mode';
import { requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold } from '@/modules/hiring/components';
import { arePlansOn, loadPlanPage } from '@/modules/plans';
import { YourPlan } from '@/modules/plans/components';
import { founding } from './founding';

export const metadata: Metadata = { title: 'Your team’s plan' };
export const dynamic = 'force-dynamic';

/** In this group for its real 404: until plans are open the page does not exist. */
export default async function HiringPlansPage() {
  if (!arePlansOn()) notFound();
  const { actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Your team’s plan" isDeclined={isDeclined} />;
  const now = new Date();
  const [page, offer] = await Promise.all([
    loadPlanPage({ companyId: actor.companyId }, { now }),
    founding(actor.companyId, now),
  ]);
  return <YourPlan audience="hiring" page={page} mode={paymentsMode()} now={now} offer={offer} />;
}
