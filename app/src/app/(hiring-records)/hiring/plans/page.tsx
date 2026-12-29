import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buyTeamPassAction } from '@/app/actions/plans';
import { paymentsMode } from '@/lib/payments-mode';
import { requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold } from '@/modules/hiring/components';
import { arePlansOn, listAllowances, listPasses } from '@/modules/plans';
import { PlansView } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Plans and passes' };
export const dynamic = 'force-dynamic';

/** In this group for its real 404: until plans are open the page does not exist. */
export default async function HiringPlansPage() {
  if (!arePlansOn()) notFound();
  const { actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Plans and passes" isDeclined={isDeclined} />;
  const owner = { companyId: actor.companyId };
  const [allowances, passes] = await Promise.all([listAllowances(owner), listPasses(owner)]);
  return (
    <PlansView
      audience="hiring"
      allowances={allowances}
      passes={passes}
      mode={paymentsMode()}
      buy={buyTeamPassAction}
      now={new Date()}
    />
  );
}
