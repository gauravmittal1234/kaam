import type { Metadata } from 'next';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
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
  const may = await canPractice(user.id);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/prep', label: 'Interview prep' }}
        title="Practice interview"
        subtitle="One question at a time, out loud. Then see what to change before the real one."
      />
      <Setup
        prepId={null}
        from={null}
        start={setupFrom(await searchParams)}
        canSpeak={canHearAnswers()}
        left={may.left}
        reason={may.reason}
      />
    </Stack>
  );
}
