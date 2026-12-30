import type { Metadata } from 'next';
import { BackLink, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getEarnings, getStatement } from '@/modules/insiders';
import { EarningsView, InsidersClosed, Rules } from '@/modules/insiders/components';
import { PAYOUT_POLICY } from '@/modules/insiders/policy';
import { getOpenings } from '@/modules/openings';

export const metadata: Metadata = {
  title: 'Your earnings',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function EarningsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const { month } = await searchParams;
  const earnings = await getEarnings(user.id);
  // Money that is owed can be seen and collected even after Insiders closes for somebody.
  if (earnings.months.length === 0 && !(await getOpenings(user.id)).insiders) {
    return <InsidersClosed />;
  }
  const latest = earnings.months[0];
  const asked = typeof month === 'string' ? await getStatement(user.id, month) : null;
  const statement = asked ?? (latest ? await getStatement(user.id, latest) : null);
  return (
    <Stack>
      <BackLink href="/insiders/offer" label="Your insider page" />
      <EarningsView earnings={earnings} statement={statement} />
      <Rules label="How payouts work" lines={PAYOUT_POLICY} />
    </Stack>
  );
}
