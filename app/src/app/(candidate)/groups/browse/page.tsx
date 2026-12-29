import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, ButtonLink, Card, EmptyState, Icon, PageHeader, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  countOpenGroups,
  GROUP_TOPICS,
  listOpenGroups,
  TOPIC_LABEL,
  type GroupTopic,
} from '@/modules/groups';
import {
  GroupCard,
  groupStyles as styles,
  JoinButton,
  TOPIC_ICON,
} from '@/modules/groups/components';
import { NetworkTabs } from '@/modules/insiders/components';
import { getOpenings } from '@/modules/openings';

/** With fewer groups than this, all of them can be seen at once: no topics to choose from. */
const TOPICS_FROM = 10;

export const metadata: Metadata = { title: 'Open groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

export default async function BrowseGroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string | string[]; page?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const { insiders } = await getOpenings(user.id);
  const params = await searchParams;
  const topic = (GROUP_TOPICS as readonly string[]).includes(one(params.topic))
    ? (one(params.topic) as GroupTopic)
    : null;
  const page = /^[1-9]\d{0,2}$/.test(one(params.page)) ? Number(one(params.page)) : 1;
  const [list, counts] = await Promise.all([
    listOpenGroups(user.id, { topic, page }),
    countOpenGroups(user.id),
  ]);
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
        title={topic ? `${TOPIC_LABEL[topic]} groups` : 'Open groups'}
        subtitle="Any candidate can join these."
      />
      <NetworkTabs current="/groups" hasInsiders={insiders} />
      {counts.total >= TOPICS_FROM || topic ? (
        <nav className={styles.topicTiles} aria-label="Topics">
          <Link href={href({ topic: null })} aria-current={topic ? undefined : 'page'}>
            <Icon name="people" />
            <span>All topics</span>
            <b>{counts.total}</b>
          </Link>
          {counts.topics.map(({ topic: value, count }) => (
            <Link
              key={value}
              href={href({ topic: value })}
              aria-current={topic === value ? 'page' : undefined}
            >
              <Icon name={TOPIC_ICON[value]} />
              <span>{TOPIC_LABEL[value]}</span>
              <b>{count}</b>
            </Link>
          ))}
        </nav>
      ) : null}
      {list.items.length === 0 ? (
        <Card>
          <EmptyState
            art="groups"
            icon="people"
            title={topic ? 'No open groups on this topic yet' : 'No open groups yet'}
            tall
            action={
              <ButtonLink
                href={topic ? `/groups/new?topic=${topic}` : '/groups/new'}
                variant="primary"
              >
                Start one
              </ButtonLink>
            }
          >
            It takes a minute, and you decide who can join.
          </EmptyState>
        </Card>
      ) : (
        <ul className={styles.groups} aria-label="Open groups">
          {list.items.map((group) => (
            <GroupCard
              key={group.groupId}
              group={group}
              action={
                group.isMember ? (
                  <Badge tone="green">You are a member</Badge>
                ) : (
                  <JoinButton groupId={group.groupId} name={group.name} inList />
                )
              }
            />
          ))}
          <li className={styles.startCard}>
            <Icon name="plus" />
            <Link href={topic ? `/groups/new?topic=${topic}` : '/groups/new'}>
              Start your own group
            </Link>
            <p>Open to all, or only for people you invite.</p>
          </li>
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
