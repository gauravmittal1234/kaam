import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  BackLink,
  Card,
  CardBody,
  DrawerButton,
  EmptyState,
  Frame,
  Icon,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  canModerate,
  getGroup,
  getGroupProfile,
  getParty,
  listFeed,
  listPagesToShare,
  markGroupRead,
  TOPIC_LABEL,
} from '@/modules/groups';
import {
  Composer,
  Feed,
  GrievanceNote,
  GroupHead,
  groupStyles as styles,
  JoinButton,
  PartyPages,
  partyStyles,
  PartyWeek,
  ProfileForm,
  SharedJobs,
} from '@/modules/groups/components';
import { GroupInvite, GroupTop } from '../GroupTop';
import { idFrom } from '../ids';

export const metadata: Metadata = { title: 'Group', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const user = await requirePageUser('candidate');
  const groupId = idFrom((await params).groupId);
  // Null for a group that does not exist, an invite-only group the caller is not in, and
  // a group the caller was removed from: all the same 404.
  const group = groupId ? await getGroup(user.id, groupId) : null;
  if (!group) notFound();

  const profile = group.isMember ? await getGroupProfile(user.id) : null;
  const appear =
    group.isParty && profile ? (
      <DrawerButton label={`You appear as ${profile.displayName}`} title="How you appear">
        <ProfileForm displayName={profile.displayName} isDigestOn={profile.isDigestOn} />
      </DrawerButton>
    ) : null;

  const about = (
    <Card className={styles.sideCard}>
      <h2>{group.isParty ? 'About this friends group' : 'About this group'}</h2>
      <ul className={styles.facts}>
        {group.topics.length > 0 ? (
          <li>
            <Icon name="flag" size="sm" />
            {group.topics.map((topic) => TOPIC_LABEL[topic] ?? topic).join(', ')}
          </li>
        ) : null}
        <li>
          <Icon name="shield" size="sm" />
          Only members can read posts. Hiring teams cannot see groups.
        </li>
        {group.isParty ? (
          <li>
            <Icon name="external" size="sm" />
            Leave at any time, under Members. Your number and your pages go at once.
          </li>
        ) : null}
      </ul>
      {appear ? <div>{appear}</div> : null}
      <GrievanceNote />
    </Card>
  );

  if (!group.isMember) {
    // An open group, seen by a candidate who has not joined: what it is, and nothing in it.
    return (
      <Stack className={styles.narrow}>
        <BackLink href="/groups/browse" label="Open groups" />
        <div className={styles.outside}>
          <GroupHead group={group} actions={<JoinButton groupId={group.groupId} />} />
          <Card>
            <EmptyState icon="lock" title="Join to read and write posts.">
              Members will see your display name and the date you joined.
            </EmptyState>
          </Card>
        </div>
        {about}
      </Stack>
    );
  }

  const [feed, party, own] = await Promise.all([
    listFeed(user.id, group.groupId, {}),
    group.isParty ? getParty(user.id, group.groupId) : null,
    group.isParty ? listPagesToShare(user.id, group.groupId) : [],
  ]);
  await markGroupRead(user.id, group.groupId);
  // Nobody would read a post, see a number or read a page yet: first somebody has to join.
  const isAlone = group.memberCount === 1;
  const moderates = group.role !== null && canModerate(group.role);
  return (
    <Stack>
      <BackLink href="/groups" label="Groups" />
      <GroupTop userId={user.id} group={group} current="posts" hasInvite={!isAlone} />
      {party && !isAlone ? (
        <div className={partyStyles.top}>
          <PartyWeek groupId={group.groupId} members={party.members} />
          <PartyPages groupId={group.groupId} pages={party.pages} own={own} />
        </div>
      ) : null}
      <Frame
        kind="rail"
        right={
          <>
            <SharedJobs posts={feed.posts} least={2} />
            {about}
          </>
        }
      >
        {isAlone ? (
          <Card data-testid="only-you">
            <EmptyState
              art="groups"
              icon="people"
              title="Only you are here so far"
              tall
              action={<GroupInvite userId={user.id} group={group} isMain />}
            >
              {group.isParty
                ? 'Send your friends one link. When one of them joins, you see each other’s week and read each other’s pages here.'
                : 'Send your friends one link. When one of them joins, you can write to each other here.'}
            </EmptyState>
          </Card>
        ) : (
          <Card>
            <CardBody>
              <Composer
                target={{ kind: 'post', groupId: group.groupId }}
                name={profile?.displayName}
              />
            </CardBody>
          </Card>
        )}
        {feed.posts.length === 0 ? (
          isAlone ? null : (
            <Card>
              <EmptyState art="groups" icon="chat" title="Nobody has written yet" tall>
                A role you spotted is a good first post.
              </EmptyState>
            </Card>
          )
        ) : (
          <Feed groupId={group.groupId} first={feed} canModerate={moderates} />
        )}
      </Frame>
    </Stack>
  );
}
