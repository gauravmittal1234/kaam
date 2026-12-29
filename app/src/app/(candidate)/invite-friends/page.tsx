import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getInviteOverview, invitePath, inviteWords } from '@/modules/growth';
import { InviteFriends } from '@/modules/growth/components';

export const metadata: Metadata = { title: 'Invite friends' };
export const dynamic = 'force-dynamic';

export default async function InviteFriendsPage() {
  const user = await requirePageUser('candidate');
  const overview = await getInviteOverview(user.id);
  const { appUrl, invitedEmails } = getConfig();
  return (
    <InviteFriends
      overview={overview}
      link={`${appUrl}${invitePath(overview.code)}`}
      words={inviteWords(overview.code)}
      isPrivate={invitedEmails !== null}
    />
  );
}
