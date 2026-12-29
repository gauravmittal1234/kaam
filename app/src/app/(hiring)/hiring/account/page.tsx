import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { AccountView } from '@/modules/account-deletion/components';
import { DeleteAccount } from '@/modules/account-deletion/components/DeleteAccount';
import { SignOutButton } from '@/modules/account-deletion/components/SignOutButton';
import { getHiringAccount } from '@/modules/hiring';
import { CompanyFrame, HiringAccountView } from '@/modules/hiring/components';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

/** Their name, how they sign in and the ways out. Before the work email is checked they can leave too. */
export default async function HiringAccountPage() {
  const user = await requirePageUser('hiring');
  if (user.isWorkEmailVerified && user.companyId !== null) {
    return (
      <HiringAccountView
        account={await getHiringAccount(user)}
        signInEmail={user.email}
        signOut={<SignOutButton />}
        deletion={<DeleteAccount email={user.email} kind="hiring" hasComingBooking={false} />}
      />
    );
  }
  return (
    <CompanyFrame current="/hiring/account">
      <AccountView email={user.email} name={user.displayName} kind="hiring" />
    </CompanyFrame>
  );
}
