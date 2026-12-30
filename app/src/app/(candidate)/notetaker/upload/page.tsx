import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { isNotetakerOn, listInterviewChoices } from '@/modules/notetaker';
import { UploadPage } from '@/modules/notetaker/components/record';

export const metadata: Metadata = {
  title: 'Send a recording',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function SendRecordingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  if (!isNotetakerOn()) redirect('/notetaker');
  const { for: wanted } = await searchParams;
  const interviews = await listInterviewChoices(user.id);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title="Send a recording you made"
        subtitle="From your phone or computer. It becomes notes like any other."
      />
      <UploadPage
        interviews={interviews}
        pickedId={interviews.find((each) => each.id === wanted)?.id ?? null}
        today={indiaDate(new Date())}
      />
    </Stack>
  );
}
