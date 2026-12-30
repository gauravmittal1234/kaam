import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ButtonLink,
  Card,
  CardBody,
  DrawerButton,
  EmptyState,
  Icon,
  PageHeader,
  Stack,
  Tucked,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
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
  ExampleRoom,
  Feed,
  GrievanceNote,
  GroupMark,
  groupStyles as styles,
  OnlyYou,
  OpenGroupRows,
  PartyCard,
  PostToGroup,
  ProfileForm,
  roomStyles as room,
  SharedJobs,
  sizeOf,
  TOPIC_ICON,
} from '@/modules/groups/components';
import { NetworkTabs } from '@/modules/insiders/components';
import { getOpenings } from '@/modules/openings';

export const metadata: Metadata = { title: 'Groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const OPEN_SHOWN = 4;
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
  const hasParty = groups.some((group) => group.isParty);
  const tabs = <NetworkTabs current="/groups" hasInsiders={insiders} />;
  const appear = (
    <DrawerButton label="How you appear" title="How you appear">
      <ProfileForm displayName={profile.displayName} isDigestOn={profile.isDigestOn} />
    </DrawerButton>
  );

  if (!hasGroups) {
    // What anybody may see of an open group: its name, what it is for and its size. Never its posts.
    return (
      <Stack>
        <PageHeader title="Groups" actions={<Tucked label="More about groups">{appear}</Tucked>} />
        {tabs}
        <section className={room.pair}>
          <div>
            <h2>You are not in any group yet</h2>
            <p>
              <span className={phone.wide}>People looking for work, helping each other. </span>
              <span className={phone.wide}>
                Only members read the posts, and hiring teams cannot see any of it.
              </span>
              <span className={phone.phone}>Hiring teams cannot see groups.</span>
            </p>
            {open.length === 0 ? (
              <p className={room.quiet}>
                <Icon name="info" size="sm" />
                No open group is here to join yet, so the first one is yours to start.
              </p>
            ) : null}
          </div>
          <div className={`${room.exampleIn} ${phone.wide}`}>
            <ExampleRoom />
          </div>
        </section>
        {open.length > 0 ? (
          <section className={room.list} aria-labelledby="to-join">
            <header className={styles.listTop}>
              <h2 id="to-join">Groups you can join now</h2>
              <Link href="/groups/browse" className={room.allOf}>
                Search all
              </Link>
            </header>
            <OpenGroupRows groups={open} />
          </section>
        ) : null}
        <PartyCard isQuiet={open.length > 0} />
        {/* One button on the page. These are links to the same form, each with its topic ticked. */}
        <Card className={styles.begin}>
          <h2>
            Start a group<span className={phone.wide}> for more people</span>
          </h2>
          <p className={phone.wide}>
            You set it up, open to all or only for people you invite. At first you are the only one
            in it. Ideas to begin with:
          </p>
          <ul>
            {STARTERS.map(({ topic, idea }) => (
              <li key={topic}>
                <Icon name={TOPIC_ICON[topic]} />
                <Link href={`/groups/new?topic=${topic}`}>{TOPIC_LABEL[topic]}</Link>
                <p className={phone.wide}>{idea}</p>
              </li>
            ))}
            <li>
              <Icon name="plus" />
              <Link href="/groups/new">Something else</Link>
              <p className={phone.wide}>Choose what it is about</p>
            </li>
          </ul>
        </Card>
        <div className={styles.foot}>
          <p className={`${styles.small} ${phone.wide}`}>
            Someone sent you an invite link? Open it to join.
          </p>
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
          <Tucked label="More about groups">
            {appear}
            <ButtonLink href="/groups/new">
              <Icon name="plus" size="sm" />
              Create a group
            </ButtonLink>
          </Tucked>
        }
      />
      {tabs}
      <div className={styles.home} data-alone={shared.length === 0 || undefined}>
        <aside className={styles.homeGroups}>
          <h2 className={phone.wide}>Your groups</h2>
          <ul className={styles.mine} aria-label="Your groups">
            {groups.map((group) => (
              <li key={group.groupId} data-testid="my-group">
                <GroupMark name={group.name} topics={group.topics} />
                <div>
                  <Link
                    href={`/groups/${group.groupId}`}
                    data-unread={group.hasUnread || undefined}
                  >
                    {group.name}
                  </Link>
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
            <li className={styles.find}>
              <span aria-hidden="true">
                <Icon name="search" />
              </span>
              <div>
                <Link href="/groups/browse">
                  Find <span className={phone.wide}>open </span>groups
                </Link>
              </div>
            </li>
          </ul>
        </aside>
        <Stack className={styles.homeFeed}>
          {shared.length > 0 ? (
            <Card data-edge>
              <CardBody>
                <PostToGroup
                  groups={shared.map(({ groupId, name }) => ({ groupId, name }))}
                  name={profile.displayName}
                />
              </CardBody>
            </Card>
          ) : alone ? (
            <OnlyYou
              title={
                groups.length > 1
                  ? 'Nobody has joined your groups yet'
                  : `Only you are in ${alone.name}`
              }
              action={
                <ButtonLink href={`/groups/${alone.groupId}`} variant="primary">
                  Invite friends
                </ButtonLink>
              }
            >
              When somebody joins, you can write to each other here.
            </OnlyYou>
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
        <aside className={styles.homeSide}>
          <SharedJobs posts={recent.posts} />
          {shared.length > 0 && !hasParty ? <PartyCard isQuiet /> : null}
          <GrievanceNote />
        </aside>
      </div>
      {shared.length === 0 && !hasParty ? <PartyCard isQuiet /> : null}
    </Stack>
  );
}
