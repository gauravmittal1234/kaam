import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { findDebriefForInterview, listUnwritten } from '@/modules/debrief';
import { Editor } from '@/modules/debrief/components';
import { LIMITS } from '@/modules/debrief/types';
import { listOwnInterviews } from '@/modules/interviews';
import { getNotes, type NotesView } from '@/modules/notetaker';
import { getConfirmedProfile } from '@/modules/profile';

export const metadata: Metadata = { title: 'Write your notes' };
export const dynamic = 'force-dynamic';

export default async function WriteNotesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { interview: wanted, from } = await searchParams;
  const recorded =
    typeof from === 'string' && /^[1-9]\d{0,8}$/.test(from)
      ? await getNotes(user.id, Number(from))
      : null;
  // Only one of the caller's own interviews can be picked; any other id is ignored.
  const [interviews, profile] = await Promise.all([
    listOwnInterviews(user.id),
    getConfirmedProfile(user.id),
  ]);
  const interview = interviews.find(
    (each) =>
      each.hasStarted &&
      (recorded
        ? each.id === recorded.bookedInterviewId ||
          (recorded.pitchId !== null &&
            each.pitchId === recorded.pitchId &&
            each.startsAt !== null &&
            indiaDate(each.startsAt) === indiaDate(recorded.startedAt))
        : String(each.id) === wanted),
  );
  const made = interview ? await findDebriefForInterview(user.id, interview.id) : null;
  if (made !== null) redirect(`/notetaker/notes/${made}`);
  const unwritten = interview ? [] : await listUnwritten(user.id);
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
        unwritten={unwritten}
        fromNotesId={recorded?.id ?? null}
        person={user.id}
        from={profile?.fullName ?? null}
        canReply={false}
        start={{
          companyName: interview?.companyName ?? recorded?.companyName ?? '',
          roleTitle: interview?.roleTitle ?? recorded?.roleTitle ?? '',
          heldOn: indiaDate(interview?.startsAt ?? recorded?.startedAt ?? new Date()),
          met: interview?.attendees.slice(0, 200) || recorded?.othersName || '',
          ...(recorded ? foundIn(recorded) : {}),
        }}
      />
    </Stack>
  );
}

/** What the recording already answers. How it went is theirs to say. */
const foundIn = ({ points }: NotesView) => {
  const of = (kind: string) => points.filter((point) => point.kind === kind);
  const promise = (isMine: boolean) => (point: NotesView['points'][number]) => ({
    isMine,
    // The notes speak to the person; in their own mail it is "my case study".
    what: (isMine ? point.text.replace(/\byour\b/g, 'my') : point.text).slice(0, LIMITS.promise),
    dueOn: point.dueOn ?? null,
  });
  return {
    askedThere: of('question')
      .slice(0, LIMITS.questions)
      .map((point) => point.text.slice(0, LIMITS.question)),
    promisedThere: [
      ...of('follow_up').map(promise(true)),
      ...of('next_step').map(promise(false)),
    ].slice(0, LIMITS.promises),
    learnedThere: ['role', 'team', 'pay', 'process']
      .flatMap(of)
      .map((point) => point.text)
      .join('\n')
      .slice(0, LIMITS.text),
  };
};
