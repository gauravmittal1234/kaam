import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getOwnApplicationForPitch } from '@/modules/hiring';
import { OwnApplicationCard } from '@/modules/hiring/components';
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
  const application = await getOwnApplicationForPitch(user.id, pitchId);
  return (
    <>
      <TrackerDetail view={view} mail={await mailState(user.id)} />
      {application ? <OwnApplicationCard application={application} /> : null}
    </>
  );
}
