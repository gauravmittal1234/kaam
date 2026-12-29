import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buyPassAction } from '@/app/actions/plans';
import { requirePageUser } from '@/lib/auth';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn, listAllowances, listPasses } from '@/modules/plans';
import { PlansView } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Plans and passes' };
export const dynamic = 'force-dynamic';

/** In this group for its real 404: until plans are open the page does not exist. */
export default async function PlansPage() {
  const user = await requirePageUser('candidate');
  if (!arePlansOn()) notFound();
  const owner = { userId: user.id };
  const [allowances, passes] = await Promise.all([listAllowances(owner), listPasses(owner)]);
  return (
    <PlansView
      audience="candidate"
      allowances={allowances}
      passes={passes}
      mode={paymentsMode()}
      buy={buyPassAction}
      now={new Date()}
    />
  );
}
