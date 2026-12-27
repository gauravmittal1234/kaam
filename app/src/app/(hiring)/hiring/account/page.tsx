import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { AccountView } from '@/modules/account-deletion/components';
import { CompanyFrame } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

/** Open to someone who has not verified a work email yet: they can leave as well. */
export default async function HiringAccountPage() {
  const user = await requirePageUser('hiring');
  return (
    <CompanyFrame current="/hiring/account">
      <AccountView email={user.email} name={user.displayName} kind="hiring" />
    </CompanyFrame>
  );
}
