import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { isNotetakerOn, listInterviewChoices } from '@/modules/notetaker';
import { RecordPage, recordStyles } from '@/modules/notetaker/components/record';
import { likelyNow, pickedFrom } from '../picked';

export const metadata: Metadata = {
  title: 'Record an interview',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

/** Record a call, a room or what somebody remembers, with nothing to install. */
export default async function RecordInterviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  if (!isNotetakerOn()) redirect('/notetaker');
  const { for: choice, interview, how } = await searchParams;
  const interviews = await listInterviewChoices(user.id);
  const isAsked = choice !== undefined || interview !== undefined;
  const pickedId = isAsked
    ? await pickedFrom(user.id, interviews, { choice, interview })
    : await likelyNow(user.id, interviews);
  const isMemo = how === 'memo';
  return (
    <Stack>
      <PageHeader
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title={isMemo ? 'Say what you remember' : 'Record an interview'}
        subtitle={
          isMemo ? (
            'While it is fresh. Only your own voice is recorded.'
          ) : (
            <>
              Nothing to install, and nobody joins the call. Already over?{' '}
              <Link className={recordStyles.over} href="/notetaker/record?how=memo">
                Say what you remember
              </Link>
            </>
          )
        }
      />
      <RecordPage interviews={interviews} pickedId={pickedId} isMemo={isMemo} />
    </Stack>
  );
}
