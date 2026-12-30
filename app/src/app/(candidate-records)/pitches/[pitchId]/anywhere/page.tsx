import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import { getDoors } from '@/modules/doors';
import { Doors, LeftOut } from '@/modules/doors/components';
import { getPageForPitch } from '@/modules/fit';
import { PageForJobLine } from '@/modules/fit/components';
import { DOORS, type Door } from '@/modules/doors/types';

export const metadata: Metadata = { title: 'Send it another way' };
export const dynamic = 'force-dynamic';

export default async function AnywherePage({
  params,
  searchParams,
}: {
  params: Promise<{ pitchId: string }>;
  searchParams: Promise<{ to?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const [{ pitchId: raw }, { to }] = await Promise.all([params, searchParams]);
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  // Only the caller's own is ever loaded, and only once there are words in it.
  const view = id && id <= 2_147_483_647 ? await getDoors(user.id, id) : null;
  if (!view) notFound();
  const jobPage = await getPageForPitch(user.id, view.pitchId);
  const start = DOORS.includes(to as Door) ? (to as Door) : 'note';
  return (
    <Stack>
      <PageHeader
        back={{ href: `/pitches/${view.pitchId}`, label: 'Your pitch' }}
        title="Send it another way"
        subtitle={`${view.roleTitle}, ${shownName(view.companyName)}. The same checked words, shaped for each place.`}
      />
      <LeftOut pitchId={view.pitchId} count={view.leftOut} />
      {jobPage ? <PageForJobLine {...jobPage} /> : null}
      <Doors view={view} today={indiaDate(new Date())} start={start} />
    </Stack>
  );
}
