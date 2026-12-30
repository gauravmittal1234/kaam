import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listAskedQuestions } from '@/modules/notetaker';
import { AskedBefore } from '@/modules/notetaker/components';
import { getPrep } from '@/modules/prep';
import { PrepReader } from '@/modules/prep/components';
import { partOf } from '@/modules/prep/parts';

export const dynamic = 'force-dynamic';

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (rawId: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  return id && id <= 2_147_483_647 ? getPrep(user.id, id) : null;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ prepId: string }>;
}): Promise<Metadata> {
  const own = await loadOwn((await params).prepId);
  return { title: own ? 'Interview prep' : 'Interview prep not found' };
}

export default async function PrepPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const prep = await loadOwn((await params).prepId);
  if (!prep) notFound();
  const user = await requirePageUser('candidate');
  // An earlier round with the same company is the best hint of the next one.
  const asked = (await listAskedQuestions(user.id)).filter(
    (each) => each.companyName?.toLowerCase() === prep.companyName.toLowerCase(),
  );
  return (
    <Stack>
      <PrepReader prep={prep} part={partOf((await searchParams).part)} />
      <AskedBefore questions={asked} title={`What ${prep.companyName} asked you before`} />
    </Stack>
  );
}
