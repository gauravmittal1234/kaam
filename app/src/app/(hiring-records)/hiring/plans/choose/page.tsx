import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { buyTeamPassAction, wishTeamPassAction } from '@/app/actions/plans';
import { paymentsMode } from '@/lib/payments-mode';
import { requireVerifiedHiringPage } from '@/modules/hiring';
import { CompanyOnHold } from '@/modules/hiring/components';
import { arePlansOn, listPasses, listWishes } from '@/modules/plans';
import { ChoosePlan } from '@/modules/plans/components';
import { founding } from '../founding';

export const metadata: Metadata = { title: 'Choose a plan' };
export const dynamic = 'force-dynamic';

export default async function ChooseTeamPlanPage({
  searchParams,
}: {
  searchParams: Promise<{ back?: string | string[] }>;
}) {
  if (!arePlansOn()) notFound();
  const { actor, isOnHold, isDeclined } = await requireVerifiedHiringPage();
  if (isOnHold) return <CompanyOnHold title="Choose a plan" isDeclined={isDeclined} />;
  const now = new Date();
  const [passes, wished, offer, { back }] = await Promise.all([
    listPasses({ companyId: actor.companyId }),
    listWishes({ companyId: actor.companyId }),
    founding(actor.companyId, now, { isOnlyOffer: true }),
    searchParams,
  ]);
  return (
    <ChoosePlan
      audience="hiring"
      passes={passes}
      mode={paymentsMode()}
      buy={buyTeamPassAction}
      wish={wishTeamPassAction}
      wished={wished}
      now={now}
      back={back}
      offer={offer}
    />
  );
}
