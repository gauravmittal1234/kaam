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
  GroupBand,
  GroupMark,
  groupStyles as styles,
  JoinButton,
  PartyCard,
  PostToGroup,
  ProfileForm,
  sizeOf,
  TOPIC_ICON,
} from '@/modules/groups/components';
import { NetworkTabs } from '@/modules/insiders/components';
import { getOpenings } from '@/modules/openings';

export const metadata: Metadata = { title: 'Groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** One shown large, and the rest beside it. */
const OPEN_SHOWN = 5;
/** Kinds of group people start: each opens the form with its topic ticked. */
const STARTERS: { topic: GroupTopic; idea: string }[] = [
  { topic: 'interview_prep', idea: 'For people with a round coming up' },
  { topic: 'product', idea: 'For people in the same work' },
  { topic: 'career_switch', idea: 'For people making the same move' },
];

export default async function GroupsPage() {
  const user = await requirePageUser('candidate');
  const { insiders } = await getOpenings(user.id);
  const [groups, recent, profile] = await Promise.all([
    listMyGroups(user.id),
    listRecentPosts(user.id, {}),
    getGroupProfile(user.id),
  ]);
  const hasGroups = groups.length > 0;
  // Somebody in no group sees which ones they could join, without another page.
  const found = hasGroups ? [] : (await listOpenGroups(user.id, { topic: null, page: 1 })).items;
  const open = found.slice(0, OPEN_SHOWN);
  // A post in a group of one would reach nobody: it is offered once somebody else is there.
  const shared = groups.filter((group) => group.memberCount > 1);
  const [alone] = groups;
  const tabs = <NetworkTabs current="/groups" hasInsiders={insiders} />;
  const appear = (
    <DrawerButton label="How you appear" title="How you appear">
      <ProfileForm displayName={profile.displayName} isDigestOn={profile.isDigestOn} />
    </DrawerButton>
  );

  if (!hasGroups) {
    // What anybody may see of an open group: its name, what it is for and its size. Never its posts.
    const [first, ...others] = open;
    return (
      <Stack>
        <PageHeader title="Groups" actions={appear} />
        {tabs}
        <div className={styles.welcome}>
          <div>
            <h2>You are not in any group yet</h2>
            <p>
              {first
                ? 'Join one below, or start your own. Only members read the posts, and hiring teams cannot see any of it.'
                : 'No open group is here to join yet, so the first one is yours to start. Only members read the posts, and hiring teams cannot see any of it.'}
            </p>
          </div>
          <Art name="groups" />
        </div>
        {first ? (
          <div className={styles.finds} data-one={others.length === 0 || undefined}>
            <section className={styles.firstFind} aria-label="A group to start with">
              <GroupBand group={{ ...first, joinMode: 'open' }} level="h3" />
              <div>
                <ul className={styles.facts}>
                  {first.topics.length > 0 ? (
                    <li>
                      <Icon name="flag" size="sm" />
                      {first.topics.map((topic) => TOPIC_LABEL[topic]).join(', ')}
                    </li>
                  ) : null}
                  <li>
                    <Icon name="eye" size="sm" />
                    Members will see your display name, and nothing else about you.
                  </li>
                </ul>
                <JoinButton groupId={first.groupId} name={first.name} />
              </div>
            </section>
            {others.length > 0 ? (
              <Card className={styles.moreFinds}>
                <header>
                  <h2>More you can join</h2>
                  <Link href="/groups/browse">See all</Link>
                </header>
                <ul aria-label="Groups you can join">
                  {others.map((group) => (
                    <li key={group.groupId} data-testid="open-group">
                      <GroupMark name={group.name} topics={group.topics} />
                      <div>
                        <Link href={`/groups/${group.groupId}`}>{group.name}</Link>
                        <p>
                          {sizeOf(group.memberCount)}
                          {group.topics[0] ? ` · ${TOPIC_LABEL[group.topics[0]]}` : ''}
                        </p>
                      </div>
                      <JoinButton groupId={group.groupId} name={group.name} inList />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        ) : null}
        <PartyCard isQuiet={first !== undefined} />
        {/* One button on the page. These are links to the same form, each with its topic ticked. */}
        <Card className={styles.begin}>
          <h2>Start a group for more people</h2>
          <p>
            You set it up, open to all or only for people you invite. At first you are the only one
            in it. Ideas to begin with:
          </p>
          <ul>
            {STARTERS.map(({ topic, idea }) => (
              <li key={topic}>
                <Icon name={TOPIC_ICON[topic]} />
                <Link href={`/groups/new?topic=${topic}`}>{TOPIC_LABEL[topic]}</Link>
                <p>{idea}</p>
              </li>
            ))}
            <li>
              <Icon name="plus" />
              <Link href="/groups/new">Something else</Link>
              <p>Choose what it is about</p>
            </li>
          </ul>
        </Card>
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
      {shared.length === 0 || groups.some((group) => group.isParty) ? null : <PartyCard />}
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
          {shared.length > 0 ? (
            <Card>
              <CardBody>
                <PostToGroup
                  groups={shared.map(({ groupId, name }) => ({ groupId, name }))}
                  name={profile.displayName}
                />
              </CardBody>
            </Card>
          ) : alone ? (
            <Card data-testid="only-you">
              <EmptyState
                art="groups"
                icon="people"
                title={
                  groups.length > 1
                    ? 'Nobody has joined your groups yet'
                    : `Only you are in ${alone.name}`
                }
                tall
                action={
                  <ButtonLink href={`/groups/${alone.groupId}`} variant="primary">
                    Invite friends
                  </ButtonLink>
                }
              >
                When somebody joins, you can write to each other here.
              </EmptyState>
            </Card>
          ) : null}
          {recent.posts.length === 0 ? (
            shared.length === 0 ? null : (
              <Card>
                <EmptyState art="groups" icon="chat" title="Nobody has written yet" tall>
                  A role you spotted is a good first post.
                </EmptyState>
              </Card>
            )
          ) : (
            <Feed groupId={null} first={recent} canModerate={false} />
          )}
        </Stack>
      </div>
      {shared.length === 0 && !groups.some((group) => group.isParty) ? <PartyCard isQuiet /> : null}
      <GrievanceNote />
    </Stack>
  );
}
