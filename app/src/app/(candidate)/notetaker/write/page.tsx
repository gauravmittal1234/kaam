import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { findDebriefForInterview } from '@/modules/debrief';
import { Editor } from '@/modules/debrief/components';
import { listOwnInterviews } from '@/modules/interviews';
import { getConfirmedProfile } from '@/modules/profile';

export const metadata: Metadata = { title: 'Write your notes' };
export const dynamic = 'force-dynamic';

export default async function WriteNotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { interview: wanted } = await searchParams;
  // Only one of the caller's own interviews can be picked; any other id is ignored.
  const [interviews, profile] = await Promise.all([
    listOwnInterviews(user.id),
    getConfirmedProfile(user.id),
  ]);
  const interview = interviews.find((each) => String(each.id) === wanted && each.hasStarted);
  const made = interview ? await findDebriefForInterview(user.id, interview.id) : null;
  if (made !== null) redirect(`/notetaker/notes/${made}`);
  return (
    <Stack>
      <PageHeader
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title="Write it down while it is fresh"
        subtitle="Only you see this. Fill in what you remember and leave the rest."
      />
      <Editor
        note={null}
        interviewId={interview?.id ?? null}
        person={user.id}
        from={profile?.fullName ?? null}
        canReply={false}
        start={{
          companyName: interview?.companyName ?? '',
          roleTitle: interview?.roleTitle ?? '',
          heldOn: indiaDate(interview?.startsAt ?? new Date()),
          met: interview?.attendees.slice(0, 200) ?? '',
        }}
      />
    </Stack>
  );
}
