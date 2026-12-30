import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buyPassAction } from '@/app/actions/plans';
import { requirePageUser } from '@/lib/auth';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn, listPasses } from '@/modules/plans';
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
  return (
    <ChoosePlan
      audience="candidate"
      passes={await listPasses({ userId: user.id })}
      mode={paymentsMode()}
      buy={buyPassAction}
      now={new Date()}
      back={(await searchParams).back}
    />
  );
}
