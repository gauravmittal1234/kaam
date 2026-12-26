import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getHiringAccount } from '@/modules/hiring';
import { VerifyView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Work email' };
export const dynamic = 'force-dynamic';

export default async function VerifyPage() {
  const user = await requirePageUser('hiring');
  return <VerifyView account={await getHiringAccount(user)} />;
}
