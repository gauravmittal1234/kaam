import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getApplyPreview } from '@/modules/hiring';
import { ApplyPreviewView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Apply through Rolish' };
export const dynamic = 'force-dynamic';

const idOf = (raw: string): number | null => {
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? id : null;
};

export default async function ApplyPage({ params }: { params: Promise<{ pitchId: string }> }) {
  const user = await requirePageUser('candidate');
  const pitchId = idOf((await params).pitchId);
  // Only the caller's own pitch is ever loaded. Anyone else's is the same as none.
  const preview = pitchId ? await getApplyPreview(user.id, pitchId) : null;
  if (!preview) notFound();
  return <ApplyPreviewView preview={preview} />;
}
