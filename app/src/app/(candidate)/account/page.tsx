import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { AccountView } from '@/modules/account-deletion/components';
import { hasComingBooking } from '@/modules/insiders';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await requirePageUser('candidate');
  return (
    <AccountView
      email={user.email}
      kind="candidate"
      hasComingBooking={await hasComingBooking(user.id)}
    />
  );
}
