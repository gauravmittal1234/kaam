import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buyPassAction, wishPassAction } from '@/app/actions/plans';
import { requirePageUser } from '@/lib/auth';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn, listPasses, listWishes } from '@/modules/plans';
import { ChoosePlan } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Choose a plan' };
export const dynamic = 'force-dynamic';

export default async function ChoosePlanPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  if (!arePlansOn()) notFound();
  const owner = { userId: user.id };
  const [passes, wished] = await Promise.all([listPasses(owner), listWishes(owner)]);
  return (
    <ChoosePlan
      audience="candidate"
      passes={passes}
      mode={paymentsMode()}
      buy={buyPassAction}
      wish={wishPassAction}
      wished={wished}
      now={new Date()}
      back={(await searchParams).back}
    />
  );
}
