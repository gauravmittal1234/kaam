import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { listAssistantDrafts } from '@/modules/assistant';
import { getOwnApplicationForPitch } from '@/modules/hiring';
import { OwnApplicationCard } from '@/modules/hiring/components';
import { listNotes } from '@/modules/notetaker';
import { TrackerNotesCard } from '@/modules/notetaker/components';
import { getTrackerPitch, mailState } from '@/modules/outreach';
import { TrackerDetail } from '@/modules/outreach/components';

export const metadata: Metadata = { title: 'Tracker' };
export const dynamic = 'force-dynamic';

export default async function TrackerPitchPage({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const { pitchId: rawId } = await params;
  const pitchId = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  // Only the caller's own pitch is ever loaded. Anyone else's is the same as none.
  const view = pitchId && pitchId <= 2_147_483_647 ? await getTrackerPitch(user.id, pitchId) : null;
  if (!view || !pitchId) notFound();
  // Where the company's hiring team on Rolish has moved it, if the pitch reached them.
  const [application, assistantDrafts, notes] = await Promise.all([
    getOwnApplicationForPitch(user.id, pitchId),
    listAssistantDrafts(user.id, view.followUps),
    listNotes(user.id, { pitchId }),
  ]);
  return (
    <>
      <TrackerDetail
        view={view}
        mail={await mailState(user.id)}
        assistantDrafts={assistantDrafts}
      />
      {application ? <OwnApplicationCard application={application} /> : null}
      {notes.length > 0 ? <TrackerNotesCard items={notes} /> : null}
    </>
  );
}
