import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { AccountView } from '@/modules/account-deletion/components';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

/** Open to someone who has not verified a work email yet: they can leave as well. */
export default async function HiringAccountPage() {
  const user = await requirePageUser('hiring');
  return <AccountView email={user.email} kind="hiring" />;
}
