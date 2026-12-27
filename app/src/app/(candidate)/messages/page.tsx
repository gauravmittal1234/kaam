import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { listOwnApplications } from '@/modules/hiring';
import { listConversations } from '@/modules/outreach';
import { MessagesFrame, OpenNewest } from '@/modules/outreach/components';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function MessagesPage() {
  const user = await requirePageUser('candidate');
  const [conversations, applications] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
  ]);
  const threads = applications.filter((item) => item.messageCount > 0);
  const logos = await getCompanyLogos([...conversations, ...threads].map((item) => item.companyId));
  const isEmpty = conversations.length === 0 && threads.length === 0;
  const [newest] = [
    ...conversations.map((item) => ({ href: `/messages/${item.pitchId}`, at: item.lastAt })),
    ...threads.map((item) => ({
      href: `/messages/hiring/${item.applicationId}`,
      at: item.lastMessageAt ?? new Date(0),
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
  return (
    <Stack>
      <PageHeader
        title="Messages"
        subtitle="Rolish reads replies only to emails you sent from here."
      />
      {newest ? <OpenNewest href={newest.href} /> : null}
      {isEmpty ? (
        <Card>
          <EmptyState
            art="messages"
            title="No conversations yet"
            icon="chat"
            tall
            action={
              <ButtonLink href="/matches" variant="primary">
                Find a job to write to
              </ButtonLink>
            }
          >
            A conversation starts when you send a pitch by email. Replies to it appear here, and you
            can answer from here.
          </EmptyState>
        </Card>
      ) : (
        <MessagesFrame conversations={conversations} threads={threads} current={null} logos={logos}>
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
