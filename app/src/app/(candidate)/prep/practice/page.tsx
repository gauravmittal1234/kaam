import type { Metadata } from 'next';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getAllowance } from '@/modules/plans';
import { LimitNote, PassLine } from '@/modules/plans/components';
import { canHearAnswers, canPractice } from '@/modules/practice';
import { Setup } from '@/modules/practice/components';
import { setupFrom } from '@/modules/practice/setup-from';

export const metadata: Metadata = { title: 'Practice interview' };
export const dynamic = 'force-dynamic';

/** Practise with no interview booked: questions for the work the person looks for. */
export default async function GeneralPracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const [may, allowance] = await Promise.all([
    canPractice(user.id),
    getAllowance({ userId: user.id }, 'practice_answer'),
  ]);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/prep', label: 'Interview prep' }}
        title="Practice interview"
        subtitle="One question at a time, out loud. Then see what to change before the real one."
      />
      {allowance.isAllowed ? null : (
        <LimitNote allowance={allowance} owner={{ userId: user.id }} back="/prep/practice" />
      )}
      <Setup
        prepId={null}
        from={null}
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
