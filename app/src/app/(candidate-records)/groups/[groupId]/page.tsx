import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  Avatar,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Frame,
  Icon,
  PageHeader,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import {
  canModerate,
  getGroup,
  getGroupProfile,
  listFeed,
  listMembers,
  markGroupRead,
  TOPIC_LABEL,
} from '@/modules/groups';
import {
  Composer,
  Feed,
  GrievanceNote,
  groupStyles as styles,
  JoinButton,
} from '@/modules/groups/components';
import { idFrom } from '../ids';

export const metadata: Metadata = { title: 'Group', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

const MEMBERS_SHOWN = 5;

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const user = await requirePageUser('candidate');
  const groupId = idFrom((await params).groupId);
  // Null for a group that does not exist, an invite-only group the caller is not in, and
  // a group the caller was removed from: all the same 404.
  const group = groupId ? await getGroup(user.id, groupId) : null;
  if (!group) notFound();

  const size = `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`;
  const about = (
    <Card>
      <CardHeader title="About" />
      <CardBody className={styles.stack}>
        {group.description ? <p className={styles.about}>{group.description}</p> : null}
        <ul className={styles.facts}>
          <li>
            <Icon name={group.joinMode === 'open' ? 'people' : 'lock'} size="sm" />
            {group.joinMode === 'open'
              ? 'Open: any candidate can join'
              : 'Invite only: people join with a link'}
          </li>
          <li>
            <Icon name="shield" size="sm" />
            Only members can read posts. Hiring teams cannot see groups.
          </li>
          {group.topics.length > 0 ? (
            <li>
              <Icon name="text" size="sm" />
              {group.topics.map((topic) => TOPIC_LABEL[topic] ?? topic).join(', ')}
            </li>
          ) : null}
        </ul>
      </CardBody>
    </Card>
  );

  if (!group.isMember) {
    // An open group, seen by a candidate who has not joined: what it is, and nothing in it.
    return (
      <Frame kind="single">
        <PageHeader
          back={{ href: '/groups/browse', label: 'Open groups' }}
          title={group.name}
          subtitle={`${size}. Join to read and write posts.`}
          actions={<JoinButton groupId={group.groupId} />}
        />
        {about}
      </Frame>
    );
  }

  const [feed, members, profile] = await Promise.all([
    listFeed(user.id, group.groupId, {}),
    listMembers(user.id, group.groupId),
    getGroupProfile(user.id),
  ]);
  await markGroupRead(user.id, group.groupId);
  const moderates = group.role !== null && canModerate(group.role);
  const base = `/groups/${group.groupId}`;
  return (
    <div className={styles.stack}>
      <PageHeader
        back={{ href: '/groups', label: 'Groups' }}
        title={group.name}
        subtitle={size}
        actions={
          moderates ? (
            <ButtonLink href={`${base}/manage`}>
              <Icon name="gear" size="sm" />
              Manage
            </ButtonLink>
          ) : undefined
        }
      />
      <Frame
        kind="rail"
        right={
          <>
            {about}
            <Card>
              <CardHeader
                title="Members"
                actions={
                  <ButtonLink href={`${base}/members`} variant="ghost" size="sm">
                    See all
                  </ButtonLink>
                }
              />
              <CardBody>
                <ul className={styles.faces}>
                  {members.slice(0, MEMBERS_SHOWN).map((member) => (
                    <li key={member.memberId}>
                      <Avatar name={member.displayName} size="sm" />
                      <div>
                        <p>
                          {member.displayName}
                          {member.isYou ? ' (you)' : ''}
                        </p>
                        {member.role !== 'member' ? (
                          <p className={styles.small}>
                            {member.role === 'owner' ? 'Owner' : 'Moderator'}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
            <GrievanceNote />
          </>
        }
      >
        <Card>
          <CardBody>
            <Composer
              target={{ kind: 'post', groupId: group.groupId }}
              name={profile.displayName}
            />
          </CardBody>
        </Card>
        {feed.posts.length === 0 ? (
          <Card>
            <EmptyState
              icon="chat"
              title="No posts yet"
              action={
                moderates && group.joinMode === 'invite' && group.memberCount === 1 ? (
                  <ButtonLink href={`${base}/manage`}>Invite people</ButtonLink>
                ) : undefined
              }
            >
              Write the first one above.
            </EmptyState>
          </Card>
        ) : (
          <Feed groupId={group.groupId} first={feed} canModerate={moderates} />
        )}
      </Frame>
    </div>
  );
}
