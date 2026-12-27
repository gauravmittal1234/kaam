import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { listOwnApplications } from '@/modules/hiring';
import { OwnThreadsCard } from '@/modules/hiring/components';
import { listConversations, STAGE_LABEL } from '@/modules/outreach';
import { outreachStyles as styles } from '@/modules/outreach/components';
import { formatDayTime, plural, STAGE_TONE } from '@/modules/outreach/format';

export const metadata: Metadata = { title: 'Messages' };
export const dynamic = 'force-dynamic';

export default async function MessagesPage() {
  const user = await requirePageUser('candidate');
  const [conversations, applications] = await Promise.all([
    listConversations(user.id),
    listOwnApplications(user.id),
  ]);
  const hasThreads = applications.some((item) => item.messageCount > 0);
  return (
    <div className={styles.stack}>
      <OwnThreadsCard applications={applications} />
      <Card>
        <CardHeader
          level={1}
          title="Messages"
          subtitle="One conversation per pitch you have sent. Rolish reads replies only on the threads it started for you."
        />
        {conversations.length === 0 ? (
          <EmptyState
            title={hasThreads ? 'No email conversations yet' : 'No conversations yet'}
            tall={!hasThreads}
            action={
              <ButtonLink href="/pitches" variant="primary">
                Go to your pitches
              </ButtonLink>
            }
          >
            A conversation starts when you send a pitch by email. Replies to it will appear here,
            and you can answer from here.
          </EmptyState>
        ) : (
          <ul className={styles.list} aria-label="Conversations">
            {conversations.map((item) => (
              <li key={item.pitchId} data-testid="conversation-row">
                <div className={styles.listMain}>
                  <Link href={`/messages/${item.pitchId}`}>{item.roleTitle}</Link>
                  <p>
                    {item.companyName} · {formatDayTime(item.lastAt)}
                  </p>
                  {/* Text from outside: shown as text only. */}
                  <p className={styles.preview}>
                    {item.lastReplyPreview ??
                      'No reply yet. Follow-ups for this pitch are on the tracker.'}
                  </p>
                </div>
                <div className={styles.listSide}>
                  {item.unreadCount > 0 ? (
                    <span className={styles.unread}>
                      {item.unreadCount}
                      <span className="visually-hidden"> new</span>
                    </span>
                  ) : null}
                  <Badge tone={STAGE_TONE[item.stage]}>{STAGE_LABEL[item.stage]}</Badge>
                  <ButtonLink href={`/messages/${item.pitchId}`} size="sm" variant="quiet">
                    Open
                    <span className="visually-hidden">
                      {' '}
                      the conversation for {item.roleTitle},{' '}
                      {plural(item.replyCount, 'reply', 'replies')}
                    </span>
                  </ButtonLink>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
