import Link from 'next/link';
import type { ReactNode } from 'react';
import { JobCard } from '@/components/job-card';
import { Avatar, Card, Icon, type IconName } from '@/components/ui';
import { TOPIC_LABEL, type GroupTopic, type JoinMode } from '../constants';
import { formatDay } from '../format';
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

/** The top of a group in its own colour: its name, who can join, what it is for. */
export function GroupBand({
  group,
  level: Title = 'h1',
  children,
}: {
  group: {
    name: string;
    description: string;
    topics: GroupTopic[];
    joinMode: JoinMode;
    memberCount: number;
  };
  /** `p` where it is only a picture of the page. */
  level?: 'h1' | 'h2' | 'h3' | 'p';
  children?: ReactNode;
}) {
  return (
    <div className={styles.band} data-tone={toneOf(group.name)}>
      <i aria-hidden="true" />
      <i aria-hidden="true" />
      <div className={styles.bandWords}>
        <span className={styles.bandMark} aria-hidden="true">
          <Icon name={signOf(group.topics)} />
        </span>
        <div>
          <Title className={styles.bandName}>{group.name}</Title>
          <p className={styles.bandLine}>
            <Icon name={group.joinMode === 'open' ? 'people' : 'lock'} size="sm" />
            {group.joinMode === 'open' ? 'Open group' : 'Invite only'} · {sizeOf(group.memberCount)}
          </p>
        </div>
      </div>
      {group.description.trim() ? (
        <p className={styles.bandAbout}>{group.description.trim()}</p>
      ) : null}
      {children ? <div className={styles.bandSide}>{children}</div> : null}
    </div>
  );
}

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
      <GroupBand group={group}>
        {faces.length > 0 || actions ? (
          <>
            {faces.length > 0 ? (
              <Link
                href={`${base}/members`}
                className={styles.stacked}
                aria-label="See the members"
              >
                {faces.slice(0, FACES).map((name, index) => (
                  <Avatar key={index} name={name} size="sm" />
                ))}
                {group.memberCount > FACES ? <span>+{group.memberCount - FACES}</span> : null}
              </Link>
            ) : null}
            {actions}
          </>
        ) : null}
      </GroupBand>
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

/**
 * The page of a group that does not exist yet, or is being changed: the same band, tabs and
 * first post box, drawn from what is in the form. Decorative: the form says all of it.
 */
export function GroupSketch({
  group,
  you,
}: {
  group: {
    name: string;
    description: string;
    topics: GroupTopic[];
    joinMode: JoinMode;
    memberCount: number;
  };
  you: string;
}) {
  return (
    <div className={styles.sketch} aria-hidden="true">
      <GroupBand group={{ ...group, name: group.name.trim() || 'Your group' }} level="p">
        <span className={styles.stacked}>
          <Avatar name={you} size="sm" />
        </span>
      </GroupBand>
      <div className={styles.sketchTabs}>
        <b>Posts</b>
        <span>Members</span>
        <span>Manage</span>
      </div>
      <div className={styles.sketchIn}>
        <div className={styles.sketchPost}>
          <Avatar name={you} size="sm" />
          <span>Share a role or a question</span>
        </div>
        <ul className={styles.facts}>
          <li>
            <Icon name="flag" size="sm" />
            {group.topics.length > 0
              ? group.topics.map((topic) => TOPIC_LABEL[topic]).join(', ')
              : 'No topics yet'}
          </li>
          <li>
            <Icon name="shield" size="sm" />
            {group.joinMode === 'open'
              ? 'Any candidate can find it and join.'
              : 'Only people with your link can join.'}
          </li>
        </ul>
      </div>
    </div>
  );
}

/** What else is being said in a group: the first words of each post, and where it goes on. */
export function MorePosts({ groupId, posts }: { groupId: number; posts: PostView[] }) {
  if (posts.length === 0) return null;
  return (
    <Card className={styles.sideCard}>
      <h2>More from this group</h2>
      <ul className={styles.also}>
        {posts.map((post) => (
          <li key={post.postId}>
            <Avatar name={post.authorName} size="sm" />
            <div>
              <p>
                <b>{post.isYours ? 'You' : post.authorName}</b> · {formatDay(post.createdAt)}
              </p>
              <Link href={`/groups/${post.groupId}/posts/${post.postId}`}>
                {post.body || post.sharedRole?.title || 'A post'}
              </Link>
              {post.sharedRole && post.body ? (
                <p>
                  <Icon name="briefcase" size="sm" />
                  {post.sharedRole.title}
                </p>
              ) : null}
              {post.commentCount > 0 ? (
                <p>
                  <Icon name="chat" size="sm" />
                  {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <Link className={styles.sideLink} href={`/groups/${groupId}`}>
        See all posts
      </Link>
    </Card>
  );
}

const JOBS_SHOWN = 3;

/** Open jobs that members shared in these posts, each once. A job opens the post it came with. */
export function SharedJobs({
  posts,
  least = 1,
}: {
  posts: PostView[];
  /** Beside the posts themselves, one job would only say what the feed says. */
  least?: number;
}) {
  const seen = new Set<number>();
  const shared = posts.filter(({ sharedRole }) => {
    if (!sharedRole?.isOpen || seen.has(sharedRole.roleId)) return false;
    seen.add(sharedRole.roleId);
    return true;
  });
  if (shared.length < least) return null;
  return (
    <Card className={styles.sideJobs}>
      <h2>Jobs shared here</h2>
      <ul>
        {shared.slice(0, JOBS_SHOWN).map((post) => (
          <JobCard
            key={post.postId}
            look="row"
            level={3}
            company={post.sharedRole!.companyName}
            logo={post.sharedRole!.logo}
            title={
              <Link href={`/groups/${post.groupId}/posts/${post.postId}`}>
                {post.sharedRole!.title}
              </Link>
            }
            place={post.sharedRole!.place}
            pay={post.sharedRole!.pay}
          />
        ))}
      </ul>
    </Card>
  );
}
