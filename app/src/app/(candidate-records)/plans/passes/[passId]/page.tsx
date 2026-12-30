import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { askRefundAction } from '@/app/actions/plans';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { parseId } from '@/lib/http/api';
import { getPass, isRefundSent, PASS_RESULTS, usedOfPass } from '@/modules/plans';
import { ReceiptView } from '@/modules/plans/components';

export const metadata: Metadata = { title: 'Your pass' };
export const dynamic = 'force-dynamic';

/** Stays when plans are switched off again: it is the record of a payment. */
export default async function PassPage({
  params,
  searchParams,
}: {
  params: Promise<{ passId: string }>;
  searchParams: Promise<{ payment?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const passId = parseId((await params).passId);
  const pass = passId ? await getPass({ userId: user.id }, passId) : null;
  if (!pass) notFound();
  const { payment } = await searchParams;
  return (
    <ReceiptView
      pass={pass}
      used={await usedOfPass(pass.id)}
      result={PASS_RESULTS.find((one) => one === payment) ?? null}
      now={new Date()}
      isRefundSent={await isRefundSent(pass.id)}
      paidBy={user.email}
      sellerName={getConfig().waitlist.legalName ?? getConfig().appName}
      askRefund={askRefundAction}
    />
  );
}
