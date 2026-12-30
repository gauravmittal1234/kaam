import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { AccountView } from '@/modules/account-deletion/components';
import { listConnections } from '@/modules/assistant';
import { hasComingBooking } from '@/modules/insiders';
import { getMailbox, mayConnectGmail } from '@/modules/mailbox';
import { loadPlanLine } from '@/modules/plans';
import { getConfirmedProfile } from '@/modules/profile';
import { hasResumePhoto } from '@/modules/resumes';
import { loadHolds } from './holds';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await requirePageUser('candidate');
  const { mail } = getConfig().adapters;
  const [canConnectMailbox, booking, mailbox, assistants, plan, held, profile, hasPhoto] =
    await Promise.all([
      mail === 'gmail' ? mayConnectGmail(user.id) : mail !== 'off',
      hasComingBooking(user.id),
      getMailbox(user.id),
      listConnections(user.id),
      loadPlanLine({ userId: user.id }),
      loadHolds(user.id),
      getConfirmedProfile(user.id),
      hasResumePhoto(user.id),
    ]);
  return (
    <AccountView
      email={user.email}
      name={user.displayName}
      joinedOn={user.createdAt}
      kind="candidate"
      held={held}
      about={{
        headline: profile?.headline ?? null,
        place: profile?.location ?? null,
        hasPhoto,
      }}
      connections={{
        mailbox: mailbox && {
          address: mailbox.address,
          isEnded: mailbox.status === 'needs_reconnect',
        },
        canConnectMailbox,
        assistants: assistants.map((one) => one.name),
        plan,
      }}
      hasComingBooking={booking}
    />
  );
}
