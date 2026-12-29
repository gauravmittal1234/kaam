import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getApplyPreview } from '@/modules/hiring';
import { nextPitchHref } from '@/app/(candidate)/fresh-matches';
import { Applied } from './Applied';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getApplyPreview(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ pitchId: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).pitchId);
  return { title: own ? 'Apply through Rolish' : 'Pitch not found' };
}

export default async function ApplyPage({ params }: { params: Promise<{ pitchId: string }> }) {
  const user = await requirePageUser('candidate');
  const preview = await loadOwn((await params).pitchId);
  if (!preview) notFound();
  // It is read, and applied with, in one place: the pitch itself.
  if (preview.applicationId === null) redirect(`/pitches/${preview.pitchId}`);
  return <Applied preview={preview} nextHref={await nextPitchHref(user.id, new Date())} />;
}
