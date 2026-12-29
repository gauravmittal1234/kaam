import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, OpenNewest, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnApplications, threadsOf } from '@/modules/hiring';
import { listConversations } from '@/modules/outreach';
import { MessagesFrame } from '@/modules/outreach/components';
import { listOwnInvitations } from '@/modules/people';
import { getConfirmedProfile } from '@/modules/profile';
import { SetUpLink } from '../SetUpLink';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function MessagesPage() {
  const user = await requirePageUser('candidate');
  const [conversations, applications, invitations] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
    listOwnInvitations(user.id),
  ]);
  const threads = threadsOf(applications);
  const logos = await getCompanyLogos(
    [...conversations, ...threads, ...invitations].map((item) => item.companyId),
  );
  const isEmpty = conversations.length + threads.length + invitations.length === 0;
  // Without a profile there are no jobs to write to: the way starts one step before.
  const hasProfile = !isEmpty || (await getConfirmedProfile(user.id)) !== null;
  // The newest one that waits for an answer, and only then the newest.
  const [newest] = [
    ...conversations.map((item) => ({
      href: `/messages/${item.pitchId}`,
      at: item.lastAt,
      waits: item.needsAnswer,
    })),
    ...threads.map((item) => ({
      href: `/messages/hiring/${item.applicationId}`,
      at: item.latest.at,
      waits: item.needsAnswer,
    })),
    ...invitations.map((item) => ({
      href: `/messages/invitations/${item.invitationId}`,
      at: item.last.at,
      waits: item.needsAnswer,
    })),
  ].sort((a, b) => Number(b.waits) - Number(a.waits) || b.at.getTime() - a.at.getTime());
  return (
    <Stack>
      {isEmpty ? <PageHeader title="Messages" /> : null}
      {newest ? <OpenNewest href={newest.href} /> : null}
      {isEmpty ? (
        <Card>
          <EmptyState
            art="messages"
            title="No conversations yet"
            icon="chat"
            tall
            action={
              hasProfile ? (
                <ButtonLink href="/matches" variant="primary">
                  Find a job to write to
                </ButtonLink>
              ) : (
                <SetUpLink userId={user.id} />
              )
            }
          >
            When you send a pitch, the answer comes back here and you reply from here.
          </EmptyState>
        </Card>
      ) : (
        <MessagesFrame
          invitations={invitations}
          conversations={conversations}
          threads={threads}
          current={null}
          logos={logos}
        >
          <Card>
            {/* Seen for a moment on a wide screen; a phone shows only the list. */}
            <EmptyState
              title="Opening your newest conversation"
              icon="chat"
              tall
              action={newest ? <ButtonLink href={newest.href}>Open it</ButtonLink> : undefined}
            >
              Nothing goes out until you approve it and press Send.
            </EmptyState>
          </Card>
        </MessagesFrame>
      )}
    </Stack>
  );
}
