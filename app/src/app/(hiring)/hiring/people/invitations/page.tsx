import type { Metadata } from 'next';
import { getHiringAccount, getHiringPageActor } from '@/modules/hiring';
import { CompanyOnHold, VerifyFirst } from '@/modules/hiring/components';
import { getSentInvitation, listSentInvitations } from '@/modules/people';
import { InvitationsView } from '@/modules/people/components';

export const metadata: Metadata = { title: 'Invited people' };
export const dynamic = 'force-dynamic';

export default async function InvitationsPage({
  searchParams,
}: {
  searchParams: Promise<{ open?: string | string[] }>;
}) {
  const { user, actor, isOnHold, isDeclined } = await getHiringPageActor();
  if (!actor) return <VerifyFirst title="Find people" account={await getHiringAccount(user)} />;
  if (isOnHold) return <CompanyOnHold title="Find people" isDeclined={isDeclined} />;
  const [sent, query] = await Promise.all([listSentInvitations(actor), searchParams]);
  const asked = sent.find(({ invitationId }) => String(invitationId) === String(query.open));
  const chosen = asked ?? sent.find(({ unread }) => unread > 0) ?? sent[0];
  const open = chosen ? await getSentInvitation(actor, chosen.invitationId) : null;
  return <InvitationsView sent={sent} open={open} isOpen={asked !== undefined} />;
}
