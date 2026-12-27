import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { AccountView } from '@/modules/account-deletion/components';
import { listConnections } from '@/modules/assistant';
import { hasComingBooking } from '@/modules/insiders';
import { getMailbox } from '@/modules/mailbox';

export const metadata: Metadata = { title: 'Your account' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await requirePageUser('candidate');
  const [booking, mailbox, assistants] = await Promise.all([
    hasComingBooking(user.id),
    getMailbox(user.id),
    listConnections(user.id),
  ]);
  return (
    <AccountView
      email={user.email}
      name={user.displayName}
      kind="candidate"
      connections={{
        mailbox: mailbox && {
          address: mailbox.address,
          isEnded: mailbox.status === 'needs_reconnect',
        },
        assistants: assistants.map((one) => one.name),
      }}
      hasComingBooking={booking}
    />
  );
}
