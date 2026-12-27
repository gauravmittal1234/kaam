import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnApplications } from '@/modules/hiring';
import { listConversations } from '@/modules/outreach';
import { MessagesFrame } from '@/modules/outreach/components';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function MessagesPage() {
  const user = await requirePageUser('candidate');
  const [conversations, applications] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
  ]);
  const threads = applications.filter((item) => item.messageCount > 0);
  const isEmpty = conversations.length === 0 && threads.length === 0;
  const unread =
    conversations.reduce((sum, item) => sum + item.unreadCount, 0) +
    threads.reduce((sum, item) => sum + item.unreadMessages, 0);
  return (
    <Stack>
      <PageHeader
        title="Messages"
        subtitle="Rolish reads replies only on the threads it started for you."
      />
      {isEmpty ? (
        <Card>
          <EmptyState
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
        <MessagesFrame conversations={conversations} threads={threads} current={null}>
          <Card>
            <EmptyState
              title={unread > 0 ? 'You have something new to read' : 'Choose a conversation'}
              icon="chat"
              tall
            >
              Each application you send has one: what you wrote, what came back, and your next
              reply. Nothing goes out until you approve it and press Send.
            </EmptyState>
          </Card>
        </MessagesFrame>
      )}
    </Stack>
  );
}
