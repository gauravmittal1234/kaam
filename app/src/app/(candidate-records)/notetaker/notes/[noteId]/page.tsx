import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { writeNearDay } from '@/lib/india-time';
import { canDraftReply, getDebrief, listUnwritten } from '@/modules/debrief';
import { Editor } from '@/modules/debrief/components';
import { getConfirmedProfile } from '@/modules/profile';

export const metadata: Metadata = { title: 'Your interview notes' };
export const dynamic = 'force-dynamic';

export default async function NotesPage({ params }: { params: Promise<{ noteId: string }> }) {
  const user = await requirePageUser('candidate');
  const { noteId: raw } = await params;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  // Only the caller's own is ever loaded. Anyone else's is the same as none.
  const note = id && id <= 2_147_483_647 ? await getDebrief(user.id, id) : null;
  if (!note) notFound();
  const [profile, canReply, unwritten] = await Promise.all([
    getConfirmedProfile(user.id),
    canDraftReply(user.id, note),
    note.interviewId === null ? listUnwritten(user.id) : [],
  ]);
  return (
    <Stack>
      <PageHeader
        isRecord
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title={note.companyName}
        subtitle={`${note.roleTitle}, ${writeNearDay(note.heldOn)}`}
      />
      <Editor
        key={note.id}
        note={note}
        interviewId={note.interviewId}
        unwritten={unwritten}
        person={user.id}
        from={profile?.fullName ?? null}
        canReply={canReply}
        start={note}
      />
    </Stack>
  );
}
