import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getNotes, listInterviewChoices, type NotesView } from '@/modules/notetaker';
import {
  AutoRefresh,
  isWaiting,
  SessionView,
  type AfterCallFacts,
} from '@/modules/notetaker/components';
import { getTrackerPitch } from '@/modules/outreach';
import { isEnded } from '@/modules/outreach/types';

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
      <SessionView notes={notes} facts={await factsOf(notes)} />
      {isWaiting(notes) ? <AutoRefresh /> : null}
    </>
  );
}

/** What can be done with these notes now. */
async function factsOf(notes: NotesView): Promise<AfterCallFacts> {
  const user = await requirePageUser('candidate');
  const hasNone = notes.pitchId === null && notes.bookedInterviewId === null;
  const [pitch, choices] = await Promise.all([
    notes.pitchId === null ? null : getTrackerPitch(user.id, notes.pitchId),
    hasNone ? listInterviewChoices(user.id) : [],
  ]);
  return {
    canMoveToInterview: pitch !== null && ['sent', 'replied'].includes(pitch.stage),
    canRemind: pitch !== null && !isEnded(pitch.stage),
    interviews: choices.map((each) => ({
      id: each.id,
      label: `${each.roleTitle}, ${each.companyName}`,
    })),
  };
}
