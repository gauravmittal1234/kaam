import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { shownName } from '@/lib/shown-name';
import { getPrep } from '@/modules/prep';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';
import { canHearAnswers, canPractice } from '@/modules/practice';
import { Setup } from '@/modules/practice/components';
import { setupFrom } from '@/modules/practice/setup-from';

export const metadata: Metadata = { title: 'Practice interview' };
export const dynamic = 'force-dynamic';

/** Practise with the questions of one preparation. */
export default async function PrepPracticePage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { prepId: raw } = await params;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  const prep = id && id <= 2_147_483_647 ? await getPrep(user.id, id) : null;
  if (!prep) notFound();
  const [may, allowance] = await Promise.all([
    canPractice(user.id),
    getAllowance({ userId: user.id }, 'practice_answer'),
  ]);
  return (
    <Stack>
      <PageHeader
        back={{ href: `/prep/${prep.id}`, label: 'Your preparation' }}
        title="Practice interview"
        subtitle="One question at a time, out loud. Then see what to change before the real one."
      />
      {allowance.isAllowed ? null : (
        <LimitNote allowance={allowance} owner={{ userId: user.id }} back="/prep/practice" />
      )}
      <Setup
        prepId={prep.id}
        from={prep.ready ? `${prep.roleTitle} at ${shownName(prep.companyName)}` : null}
        start={setupFrom(await searchParams)}
        canSpeak={canHearAnswers()}
        left={may.left}
        reason={may.reason}
        passLine={
          allowance.isAllowed ? <PassLine allowance={allowance} back="/prep/practice" /> : null
        }
      />
    </Stack>
  );
}
