import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink, Frame, Icon, PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import {
  countOpenGroups,
  GROUP_NAME_MAX,
  GROUP_TOPICS,
  listOpenGroups,
  type GroupTopic,
} from '@/modules/groups';
import {
  ExampleRoom,
  FindGroups,
  groupStyles as styles,
  OpenGroupRows,
  roomStyles as room,
} from '@/modules/groups/components';
import { NetworkTabs } from '@/modules/insiders/components';
import { getOpenings } from '@/modules/openings';

export const metadata: Metadata = { title: 'Open groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

export default async function BrowseGroupsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[];
    topic?: string | string[];
    page?: string | string[];
  }>;
}) {
  const user = await requirePageUser('candidate');
  const { insiders } = await getOpenings(user.id);
  const params = await searchParams;
  const topic = (GROUP_TOPICS as readonly string[]).includes(one(params.topic))
    ? (one(params.topic) as GroupTopic)
    : null;
  const words = one(params.q).slice(0, GROUP_NAME_MAX);
  const page = /^[1-9]\d{0,2}$/.test(one(params.page)) ? Number(one(params.page)) : 1;
  const [list, counts] = await Promise.all([
    listOpenGroups(user.id, { topic, page, words }),
    countOpenGroups(user.id),
  ]);
  const href = (next: number) => {
    const query = new URLSearchParams();
    if (words) query.set('q', words);
    if (topic) query.set('topic', topic);
    if (next > 1) query.set('page', String(next));
    const text = query.toString();
    return text ? `/groups/browse?${text}` : '/groups/browse';
  };
  const start = topic ? `/groups/new?topic=${topic}` : '/groups/new';
  const isSearch = words !== '' || topic !== null;
  return (
    <Stack>
      <PageHeader title="Open groups" subtitle="Any candidate can join these." />
      <NetworkTabs current="/groups" hasInsiders={insiders} />
      <Frame
        kind="rail"
        right={
          <>
            <div className={phone.wide}>
              <ExampleRoom />
            </div>
            <div className={room.own}>
              <Icon name="plus" />
              <div>
                <Link href={start}>Start your own group</Link>
                <p className={phone.wide}>Open to all, or only for people you invite.</p>
              </div>
            </div>
          </>
        }
      >
        <div className={room.list}>
          {counts.total > 0 ? (
            <FindGroups words={words} topic={topic} topics={counts.topics} />
          ) : null}
          {list.items.length > 0 ? (
            <OpenGroupRows groups={list.items} />
          ) : (
            <div className={room.none} role="status">
              <h2>{isSearch ? 'No open group matches that' : 'No open groups yet'}</h2>
              <p>Start it yourself. It takes a minute, and you decide who can join.</p>
              <ButtonLink href={start} variant="primary">
                Start one
              </ButtonLink>
            </div>
          )}
        </div>
        {page > 1 || list.hasMore ? (
          <nav className={styles.pager} aria-label="Pages">
            {page > 1 ? (
              <ButtonLink href={href(page - 1)} size="sm">
                Previous
              </ButtonLink>
            ) : null}
            <span className={styles.small}>Page {page}</span>
            {list.hasMore ? (
              <ButtonLink href={href(page + 1)} size="sm">
                Next
              </ButtonLink>
            ) : null}
          </nav>
        ) : null}
      </Frame>
    </Stack>
  );
}
