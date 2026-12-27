import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Art,
  ButtonLink,
  Card,
  CardBody,
  DrawerButton,
  EmptyState,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  getGroupProfile,
  listMyGroups,
  listOpenGroups,
  listRecentPosts,
  TOPIC_LABEL,
  type GroupTopic,
} from '@/modules/groups';
import {
  Feed,
  GrievanceNote,
  GroupCard,
  GroupMark,
  groupStyles as styles,
  JoinButton,
  PostToGroup,
  ProfileForm,
  sizeOf,
  TOPIC_ICON,
} from '@/modules/groups/components';
import { isBookingOn } from '@/modules/insiders';
import { NetworkTabs } from '@/modules/insiders/components';

export const metadata: Metadata = { title: 'Groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Whole rows of three. */
const OPEN_SHOWN = 6;
const ROW = 3;
/** Kinds of group people start: each opens the form with its topic ticked. */
const STARTERS: { topic: GroupTopic; idea: string }[] = [
  { topic: 'interview_prep', idea: 'Practise with others who have a round coming up' },
  { topic: 'product', idea: 'Roles and notes from people in the same work' },
  { topic: 'career_switch', idea: 'Others who are making the same move' },
];

export default async function GroupsPage() {
  const user = await requirePageUser('candidate');
  const [groups, recent, profile] = await Promise.all([
    listMyGroups(user.id),
    listRecentPosts(user.id, {}),
    getGroupProfile(user.id),
  ]);
  const hasGroups = groups.length > 0;
  // Somebody in no group sees which ones they could join, without another page.
  const found = hasGroups ? [] : (await listOpenGroups(user.id, { topic: null, page: 1 })).items;
  const open = found.slice(0, found.length >= OPEN_SHOWN ? OPEN_SHOWN : ROW);
  const tabs = <NetworkTabs current="/groups" isBookingOn={isBookingOn()} />;
  const appear = (
    <DrawerButton label="How you appear" title="How you appear">
      <ProfileForm displayName={profile.displayName} isDigestOn={profile.isDigestOn} />
    </DrawerButton>
  );

  if (!hasGroups) {
    return (
      <Stack>
        <PageHeader title="Groups" actions={appear} />
        {tabs}
        <Card className={styles.welcome}>
          <div>
            <h2>You are not in any group yet</h2>
            <p>
              Candidates share roles, interview notes and advice here. Hiring teams cannot see it.
            </p>
            <ButtonLink href="/groups/new" variant={open.length > 0 ? 'outline' : 'primary'}>
              {open.length > 0 ? 'Create a group' : 'Create the first group'}
            </ButtonLink>
          </div>
          <Art name="groups" />
        </Card>
        {open.length > 0 ? (
          <section className={styles.block}>
            <header>
              <h2>Join one now</h2>
              <Link href="/groups/browse">See all</Link>
            </header>
            <ul className={styles.groups} aria-label="Groups you can join">
              {open.map((group) => (
                <GroupCard
                  key={group.groupId}
                  group={group}
                  level="h3"
                  action={<JoinButton groupId={group.groupId} name={group.name} inList />}
                />
              ))}
            </ul>
          </section>
        ) : (
          <section className={styles.block}>
            <header>
              <h2>Or start from an idea</h2>
            </header>
            <ul className={styles.starters}>
              {STARTERS.map(({ topic, idea }) => (
                <li key={topic}>
                  <Icon name={TOPIC_ICON[topic]} />
                  <Link href={`/groups/new?topic=${topic}`}>{TOPIC_LABEL[topic]}</Link>
                  <p>{idea}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className={styles.foot}>
          <p className={styles.small}>Someone sent you an invite link? Open it to join.</p>
          <GrievanceNote />
        </div>
      </Stack>
    );
  }

  return (
    <Stack>
      <PageHeader
        title="Groups"
        actions={
          <>
            {appear}
            <ButtonLink href="/groups/new">
              <Icon name="plus" size="sm" />
              Create a group
            </ButtonLink>
          </>
        }
      />
      {tabs}
      <div className={styles.home}>
        <aside className={styles.homeGroups}>
          <h2>Your groups</h2>
          <ul className={styles.mine} aria-label="Your groups">
            {groups.map((group) => (
              <li key={group.groupId} data-testid="my-group">
                <GroupMark name={group.name} topics={group.topics} />
                <div>
                  <Link href={`/groups/${group.groupId}`}>{group.name}</Link>
                  <p className={styles.small}>
                    {group.hasUnread ? (
                      <span className={styles.unread}>New activity</span>
                    ) : (
                      sizeOf(group.memberCount)
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <ButtonLink href="/groups/browse" variant="ghost" className={styles.find}>
            <Icon name="search" size="sm" />
            Find open groups
          </ButtonLink>
        </aside>
        <Stack className={styles.homeFeed}>
          <Card>
            <CardBody>
              <PostToGroup
                groups={groups.map(({ groupId, name }) => ({ groupId, name }))}
                name={profile.displayName}
              />
            </CardBody>
          </Card>
          {recent.posts.length === 0 ? (
            <Card>
              <EmptyState art="groups" icon="chat" title="Nobody has written yet" tall>
                A role you spotted is a good first post.
              </EmptyState>
            </Card>
          ) : (
            <Feed groupId={null} first={recent} canModerate={false} />
          )}
        </Stack>
      </div>
      <GrievanceNote />
    </Stack>
  );
}
