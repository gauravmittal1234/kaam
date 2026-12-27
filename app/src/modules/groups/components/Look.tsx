import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, Icon, type IconName } from '@/components/ui';
import { TOPIC_LABEL, type GroupTopic, type JoinMode } from '../constants';
import type { PostView } from '../posts';
import styles from './groups.module.css';

export const TOPIC_ICON: Record<GroupTopic, IconName> = {
  product: 'idea',
  engineering: 'sliders',
  design: 'edit',
  data: 'search',
  sales_marketing: 'flag',
  operations: 'gear',
  finance: 'rupee',
  people_hr: 'people',
  freshers: 'star',
  career_switch: 'external',
  interview_prep: 'chat',
  remote_work: 'home',
};

/** A group has no picture of its own: its name picks one of five colours, its topic the sign. */
const TONES = 5;
const toneOf = (name: string) =>
  [...name].reduce((total, char) => (total * 31 + char.charCodeAt(0)) % 9973, 7) % TONES;

const signOf = (topics: GroupTopic[]): IconName =>
  topics[0] ? (TOPIC_ICON[topics[0]] ?? 'people') : 'people';

/** The band across the top of a group. Decorative. */
export function GroupCover({ name, topics }: { name: string; topics: GroupTopic[] }) {
  return (
    <div className={styles.cover} data-tone={toneOf(name)} aria-hidden="true">
      <i />
      <i />
      <Icon name={signOf(topics)} />
    </div>
  );
}

/** The same colour and sign, small. Decorative: put the name next to it. */
export function GroupMark({ name, topics }: { name: string; topics: GroupTopic[] }) {
  return (
    <span className={styles.mark} data-tone={toneOf(name)} aria-hidden="true">
      <Icon name={signOf(topics)} />
    </span>
  );
}

export const sizeOf = (count: number) => `${count} ${count === 1 ? 'member' : 'members'}`;

/** One group to look at or join: cover, name, what it is for, how many are in it. */
export function GroupCard({
  group,
  action,
  level = 'h2',
}: {
  group: {
    groupId: number;
    name: string;
    description: string;
    topics: GroupTopic[];
    memberCount: number;
  };
  action: ReactNode;
  level?: 'h2' | 'h3';
}) {
  const Title = level;
  return (
    <li className={styles.group} data-testid="open-group">
      <GroupCover name={group.name} topics={group.topics} />
      <div className={styles.groupIn}>
        <Title>
          <Link href={`/groups/${group.groupId}`}>{group.name}</Link>
        </Title>
        {group.topics.length > 0 ? (
          <p className={styles.small}>
            {group.topics.map((value) => TOPIC_LABEL[value] ?? value).join(', ')}
          </p>
        ) : null}
        <p className={styles.groupAbout}>{group.description}</p>
      </div>
      <div className={styles.groupFoot}>
        <span className={styles.small}>
          <Icon name="people" size="sm" />
          {sizeOf(group.memberCount)}
        </span>
        {action}
      </div>
    </li>
  );
}

const FACES = 5;

/** The top of a group: who it is, who is in it, and its tabs. The same on each of its pages. */
export function GroupHead({
  group,
  faces = [],
  current,
  canManage,
  reports = 0,
  actions,
}: {
  group: {
    groupId: number;
    name: string;
    description: string;
    topics: GroupTopic[];
    joinMode: JoinMode;
    memberCount: number;
  };
  /** Display names. Only for a member. */
  faces?: string[];
  /** Without it there are no tabs: the caller is not in the group. */
  current?: 'posts' | 'members' | 'manage';
  canManage?: boolean;
  reports?: number;
  actions?: ReactNode;
}) {
  const base = `/groups/${group.groupId}`;
  const tabs = [
    { key: 'posts', label: 'Posts', href: base },
    { key: 'members', label: 'Members', href: `${base}/members` },
    ...(canManage ? [{ key: 'manage', label: 'Manage', href: `${base}/manage` }] : []),
  ];
  return (
    <header className={styles.head}>
      <GroupCover name={group.name} topics={group.topics} />
      <div className={styles.headIn}>
        <div className={styles.headWords}>
          <h1>{group.name}</h1>
          <p>
            <Icon name={group.joinMode === 'open' ? 'people' : 'lock'} size="sm" />
            {group.joinMode === 'open' ? 'Open group' : 'Invite only'} · {sizeOf(group.memberCount)}
          </p>
        </div>
        <div className={styles.headSide}>
          {faces.length > 0 ? (
            <Link href={`${base}/members`} className={styles.stacked} aria-label="See the members">
              {faces.slice(0, FACES).map((name, index) => (
                <Avatar key={index} name={name} size="sm" />
              ))}
              {group.memberCount > FACES ? <span>+{group.memberCount - FACES}</span> : null}
            </Link>
          ) : null}
          {actions}
        </div>
      </div>
      {current ? (
        <nav className={styles.headTabs} aria-label={group.name}>
          {tabs.map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={tab.key === current ? 'page' : undefined}
            >
              {tab.label}
              {tab.key === 'manage' && reports > 0 ? (
                <b>
                  {reports}
                  <span className="visually-hidden"> open reports</span>
                </b>
              ) : null}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

/** What else is being said in a group: the first words of each post, and where it goes on. */
export function MorePosts({
  group,
  posts,
}: {
  group: { groupId: number; name: string };
  posts: PostView[];
}) {
  return (
    <section className={styles.also} aria-labelledby="more-posts">
      <h2 id="more-posts">Also in {group.name}</h2>
      {posts.length > 0 ? (
        <ul>
          {posts.map((post) => (
            <li key={post.postId}>
              <Avatar name={post.authorName} size="sm" />
              <div>
                <Link href={`/groups/${post.groupId}/posts/${post.postId}`}>
                  {post.body || post.sharedRole?.title || 'A post'}
                </Link>
                <p>
                  {post.isYours ? 'You' : post.authorName}
                  {post.commentCount > 0
                    ? ` · ${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'}`
                    : ''}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nothing else yet.</p>
      )}
      <Link className={styles.link} href={`/groups/${group.groupId}`}>
        All posts
      </Link>
    </section>
  );
}
