import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { writeMoment } from '@/lib/india-time';
import { getWork } from '@/modules/fit';
import { FitEditor } from '@/modules/fit/components';

export const metadata: Metadata = { title: 'Your page for this job' };
export const dynamic = 'force-dynamic';

export default async function JobPage({ params }: { params: Promise<{ pageId: string }> }) {
  const user = await requirePageUser('candidate');
  const { pageId: raw } = await params;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  const work = id && id <= 2_147_483_647 ? await getWork(user.id, id) : null;
  if (!work) notFound();
  const { count, last } = work.state.views;
  return (
    <FitEditor
      {...work}
      viewsText={
        count === 0
          ? 'No views yet.'
          : `${count.toLocaleString('en-IN')} ${count === 1 ? 'view' : 'views'}${last ? `, the latest on ${writeMoment(last)}` : ''}.`
      }
    />
  );
}
