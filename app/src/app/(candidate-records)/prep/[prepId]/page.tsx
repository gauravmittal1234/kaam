import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getPrep } from '@/modules/prep';
import { PrepReader } from '@/modules/prep/components';
import { partOf } from '@/modules/prep/parts';

export const metadata: Metadata = { title: 'Interview prep' };
export const dynamic = 'force-dynamic';

export default async function PrepPage({
  params,
  searchParams,
}: {
  params: Promise<{ prepId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePageUser('candidate');
  const { prepId: rawId } = await params;
  const prepId = /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : null;
  // Only the caller's own is ever loaded. Anyone else's is the same as none.
  const prep = prepId && prepId <= 2_147_483_647 ? await getPrep(user.id, prepId) : null;
  if (!prep) notFound();
  return <PrepReader prep={prep} part={partOf((await searchParams).part)} />;
}
