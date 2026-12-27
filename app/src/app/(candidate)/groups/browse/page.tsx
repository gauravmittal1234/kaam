import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Badge,
  ButtonLink,
  Card,
  CompanyMark,
  EmptyState,
  PageHeader,
  Stack,
} from '@/components/ui';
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
    <Stack>
      <PageHeader
        back={{ href: '/groups', label: 'Groups' }}
        title="Open groups"
        subtitle="Any candidate can join these. Invite-only groups are not listed: a member sends you a link."
        actions={<ButtonLink href="/groups/new">Create a group</ButtonLink>}
      />
      <nav className={styles.pills} aria-label="Topics">
        <Link href={href({ topic: null })} aria-current={topic ? undefined : 'page'}>
          All topics
        </Link>
        {GROUP_TOPICS.map((value) => (
          <Link
            key={value}
            href={href({ topic: value })}
            aria-current={topic === value ? 'page' : undefined}
          >
            {TOPIC_LABEL[value]}
          </Link>
        ))}
      </nav>
      {list.items.length === 0 ? (
        <Card>
          <EmptyState
            art="groups"
            icon="people"
            title={topic ? 'No open groups on this topic yet' : 'No open groups yet'}
            tall
            action={
              topic ? <ButtonLink href="/groups/browse">See all topics</ButtonLink> : undefined
            }
          >
            You could create the first one.
          </EmptyState>
        </Card>
      ) : (
        <ul className={styles.groups} aria-label="Open groups">
          {list.items.map((group) => (
            <li key={group.groupId} className={styles.group} data-testid="open-group">
              <div className={styles.groupHead}>
                <CompanyMark name={group.name} size="lg" />
                <div>
                  <h2>
                    <Link href={`/groups/${group.groupId}`}>{group.name}</Link>
                  </h2>
                  <p className={styles.small}>
                    {group.topics.map((value) => TOPIC_LABEL[value] ?? value).join(', ')}
                  </p>
                </div>
              </div>
              <p className={styles.groupAbout}>{group.description}</p>
              <div className={styles.groupFoot}>
                <span className={styles.small}>
                  {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                </span>
                {group.isMember ? (
                  <Badge tone="green">You are a member</Badge>
                ) : (
                  <JoinButton groupId={group.groupId} name={group.name} inList />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {page > 1 || list.hasMore ? (
        <nav className={styles.pager} aria-label="Pages">
          {page > 1 ? (
            <ButtonLink href={href({ page: page - 1 })} size="sm">
              Previous
            </ButtonLink>
          ) : null}
          <span className={styles.small}>Page {page}</span>
          {list.hasMore ? (
            <ButtonLink href={href({ page: page + 1 })} size="sm">
              Next
            </ButtonLink>
          ) : null}
        </nav>
      ) : null}
    </Stack>
  );
}
