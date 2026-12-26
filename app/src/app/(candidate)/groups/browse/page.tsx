import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { GROUP_TOPICS, listOpenGroups, TOPIC_LABEL, type GroupTopic } from '@/modules/groups';
import { groupStyles as styles, JoinButton } from '@/modules/groups/components';

export const metadata: Metadata = { title: 'Open groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

export default async function BrowseGroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string | string[]; page?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const params = await searchParams;
  const topic = (GROUP_TOPICS as readonly string[]).includes(one(params.topic))
    ? (one(params.topic) as GroupTopic)
    : null;
  const page = /^[1-9]\d{0,2}$/.test(one(params.page)) ? Number(one(params.page)) : 1;
  const list = await listOpenGroups(user.id, { topic, page });
  const href = (next: { topic?: GroupTopic | null; page?: number }) => {
    const query = new URLSearchParams();
    const nextTopic = next.topic === undefined ? topic : next.topic;
    if (nextTopic) query.set('topic', nextTopic);
    if (next.page && next.page > 1) query.set('page', String(next.page));
    const text = query.toString();
    return text ? `/groups/browse?${text}` : '/groups/browse';
  };
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Open groups"
          subtitle="Any candidate can join these. Invite-only groups are not listed: you join those with a link from a member."
          actions={
            <ButtonLink href="/groups" variant="quiet" size="sm">
              Your groups
            </ButtonLink>
          }
        />
        <nav className={styles.section} aria-label="Topics">
          <div className={styles.row}>
            <ButtonLink
              href={href({ topic: null })}
              size="sm"
              variant={topic ? 'quiet' : 'primary'}
            >
              All topics
            </ButtonLink>
            {GROUP_TOPICS.map((value) => (
              <ButtonLink
                key={value}
                href={href({ topic: value })}
                size="sm"
                variant={topic === value ? 'primary' : 'quiet'}
              >
                {TOPIC_LABEL[value]}
              </ButtonLink>
            ))}
          </div>
        </nav>
        {list.items.length === 0 ? (
          <EmptyState
            title={topic ? 'No open groups on this topic yet' : 'No open groups yet'}
            headingLevel={2}
            action={
              <ButtonLink href="/groups/new" variant="outline">
                Create a group
              </ButtonLink>
            }
          >
            You could start the first one.
          </EmptyState>
        ) : (
          <ul className={styles.list} aria-label="Open groups">
            {list.items.map((group) => (
              <li key={group.groupId} data-testid="open-group">
                <div className={styles.spread}>
                  <Link className={styles.groupName} href={`/groups/${group.groupId}`}>
                    {group.name}
                  </Link>
                  {group.isMember ? (
                    <Badge tone="green">You are a member</Badge>
                  ) : (
                    <JoinButton groupId={group.groupId} />
                  )}
                </div>
                {group.description ? <p className={styles.small}>{group.description}</p> : null}
                <div className={styles.badges}>
                  <Badge>
                    {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                  </Badge>
                  {group.topics.map((value) => (
                    <Badge key={value}>{TOPIC_LABEL[value] ?? value}</Badge>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        {page > 1 || list.hasMore ? (
          <div className={styles.section}>
            <div className={styles.spread}>
              {page > 1 ? (
                <ButtonLink href={href({ page: page - 1 })} size="sm" variant="quiet">
                  Previous
                </ButtonLink>
              ) : (
                <span />
              )}
              <span className={styles.small}>Page {page}</span>
              {list.hasMore ? (
                <ButtonLink href={href({ page: page + 1 })} size="sm" variant="quiet">
                  Next
                </ButtonLink>
              ) : (
                <span />
              )}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
