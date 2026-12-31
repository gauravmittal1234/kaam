import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { indiaDate, writeNearDay } from '@/lib/india-time';
import { canReadAgain, getPractice } from '@/modules/practice';
import { Report } from '@/modules/practice/components';
import { KIND_LABEL } from '@/modules/practice/types';

export const metadata: Metadata = { title: 'Your practice' };
export const dynamic = 'force-dynamic';

export default async function PracticePage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requirePageUser('candidate');
  const { sessionId: raw } = await params;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  // Only the caller's own is ever loaded. Anyone else's is the same as none.
  const session = id && id <= 2_147_483_647 ? await getPractice(user.id, id) : null;
  if (!session) notFound();
  if (session.status === 'open') redirect(`/prep/practice/${session.id}/live`);
  const about = [session.roleTitle, session.companyName].filter(Boolean).join(' at ');
  return (
    <Stack>
      <PageHeader
        isRecord
        back={
          session.prepId
            ? { href: `/prep/${session.prepId}`, label: 'Your preparation' }
            : { href: '/prep', label: 'Interview prep' }
        }
        title={`Practice: ${KIND_LABEL[session.kind].toLowerCase()}`}
        subtitle={[about, writeNearDay(indiaDate(session.createdAt))].filter(Boolean).join(' · ')}
      />
      <Report session={session} canRead={canReadAgain(session)} />
    </Stack>
  );
}
