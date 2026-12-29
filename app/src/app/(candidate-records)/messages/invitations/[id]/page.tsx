import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnApplications, threadsOf } from '@/modules/hiring';
import { listConversations } from '@/modules/outreach';
import { MessagesFrame } from '@/modules/outreach/components';
import { getOwnInvitation, listOwnInvitations } from '@/modules/people';
import { OwnInvitationView } from '@/modules/people/components';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ id: string }>;
}

/** Only the caller's own is ever loaded. Anyone else's is the same as none. */
const loadOwn = cache(async (raw: string) => {
  const user = await requirePageUser('candidate');
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  return id && id <= 2_147_483_647 ? getOwnInvitation(user.id, id) : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await loadOwn((await params).id)) ? 'Invitation' : 'Invitation not found' };
}

export default async function OwnInvitationPage({ params }: Props) {
  const user = await requirePageUser('candidate');
  const invitation = await loadOwn((await params).id);
  if (!invitation) notFound();
  const [conversations, applications, invitations] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
    listOwnInvitations(user.id),
  ]);
  const threads = threadsOf(applications);
  const logos = await getCompanyLogos(
    [...conversations, ...threads, ...invitations].map((item) => item.companyId),
  );
  return (
    <MessagesFrame
      conversations={conversations}
      threads={threads}
      invitations={invitations}
      current={`/messages/invitations/${invitation.invitationId}`}
      logos={logos}
    >
      <OwnInvitationView invitation={invitation} logo={logos.get(invitation.companyId)} />
    </MessagesFrame>
  );
}
