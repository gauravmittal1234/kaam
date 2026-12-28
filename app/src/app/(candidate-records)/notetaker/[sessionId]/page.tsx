import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getNotes } from '@/modules/notetaker';
import { AutoRefresh, isWaiting, SessionView } from '@/modules/notetaker/components';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getNotes(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).sessionId);
  return {
    title: own ? 'Interview notes' : 'Interview notes not found',
    robots: { index: false, follow: false },
  };
}

export default async function NotesPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const notes = await loadOwn((await params).sessionId);
  if (!notes) notFound();
  return (
    <>
      <SessionView notes={notes} />
      {isWaiting(notes) ? <AutoRefresh /> : null}
    </>
  );
}
