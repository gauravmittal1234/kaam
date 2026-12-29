import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { askTeamRefundAction } from '@/app/actions/plans';
import { getConfig } from '@/lib/config';
import { parseId } from '@/lib/http/api';
import { requireVerifiedHiringPage } from '@/modules/hiring';
import { getPass, isRefundSent, PASS_RESULTS, usedOfPass } from '@/modules/plans';
import { ReceiptView } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Your team’s pass' };
export const dynamic = 'force-dynamic';

/** Stays when plans are switched off again: it is the record of a payment. */
export default async function TeamPassPage({
  params,
  searchParams,
}: {
  params: Promise<{ passId: string }>;
  searchParams: Promise<{ payment?: string | string[] }>;
}) {
  const { user, actor } = await requireVerifiedHiringPage();
  const passId = parseId((await params).passId);
  const pass = passId ? await getPass({ companyId: actor.companyId }, passId) : null;
  if (!pass) notFound();
  // Given, not paid for: there is no receipt.
  if (pass.kind === 'granted') redirect('/hiring/plans');
  const { payment } = await searchParams;
  return (
    <ReceiptView
      pass={pass}
      used={await usedOfPass(pass.id)}
      result={PASS_RESULTS.find((one) => one === payment) ?? null}
      now={new Date()}
      isRefundSent={await isRefundSent(pass.id)}
      paidBy={pass.userId === user.id ? user.email : 'A colleague at your company'}
      sellerName={getConfig().waitlist.legalName ?? getConfig().appName}
      askRefund={askTeamRefundAction}
    />
  );
}
