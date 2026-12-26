import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getOwnThread } from '@/modules/hiring';
import { OwnThreadView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function HiringThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageUser('candidate');
  const applicationId = idOf((await params).id);
  // Only the caller's own application is ever loaded. Anyone else's is the same as none.
  const thread = applicationId ? await getOwnThread(user.id, applicationId) : null;
  if (!thread) notFound();
  return <OwnThreadView thread={thread} />;
}
