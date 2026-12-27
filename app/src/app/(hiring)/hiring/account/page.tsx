import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { AccountView } from '@/modules/account-deletion/components';
import { CompanyFrame } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

/**
 * For someone who has not verified a work email yet: they can leave as well. After the check
 * their account is a part of the Company page.
 */
export default async function HiringAccountPage() {
  const user = await requirePageUser('hiring');
  if (user.isWorkEmailVerified && user.companyId !== null) redirect('/hiring/verify#account');
  return (
    <CompanyFrame current="/hiring/account" hasAccount>
      <AccountView email={user.email} name={user.displayName} kind="hiring" />
    </CompanyFrame>
  );
}
