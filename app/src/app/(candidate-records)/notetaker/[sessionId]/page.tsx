import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getNotes } from '@/modules/notetaker';
import { AutoRefresh, isWaiting, SessionView } from '@/modules/notetaker/components';

export const metadata: Metadata = {
  title: 'Interview notes',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function NotesPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requirePageUser('candidate');
  const { sessionId: raw } = await params;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  // Only the caller's own is ever loaded. Anyone else's is the same as none.
  const notes = id && id <= 2_147_483_647 ? await getNotes(user.id, id) : null;
  if (!notes) notFound();
  return (
    <>
      <SessionView notes={notes} />
      {isWaiting(notes) ? <AutoRefresh /> : null}
    </>
  );
}
