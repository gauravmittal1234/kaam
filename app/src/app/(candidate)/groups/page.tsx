import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  EmptyState,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getGroupProfile, listMyGroups, listRecentPosts } from '@/modules/groups';
import {
  Feed,
  GrievanceNote,
  groupStyles as styles,
  PostToGroup,
  ProfileForm,
} from '@/modules/groups/components';

export const metadata: Metadata = { title: 'Groups', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function GroupsPage() {
  const user = await requirePageUser('candidate');
  const [groups, recent, profile] = await Promise.all([
    listMyGroups(user.id),
    listRecentPosts(user.id, {}),
    getGroupProfile(user.id),
  ]);
  const hasGroups = groups.length > 0;
  return (
    <Stack>
      <PageHeader
        title="Groups"
        subtitle="Candidates sharing roles, interview notes and advice. Hiring teams cannot see groups."
        actions={
          <>
            {hasGroups ? <ButtonLink href="/groups/browse">Find open groups</ButtonLink> : null}
            <ButtonLink href="/groups/new">
              <Icon name="plus" size="sm" />
              Create a group
            </ButtonLink>
          </>
        }
      />
      <div className={styles.home}>
        {hasGroups ? (
          <Card className={styles.homeGroups}>
            <CardHeader title="Your groups" />
            <ul className={styles.mine} aria-label="Your groups">
              {groups.map((group) => (
                <li key={group.groupId} data-testid="my-group">
                  <CompanyMark name={group.name} />
                  <div>
                    <Link href={`/groups/${group.groupId}`}>{group.name}</Link>
                    <p className={styles.small}>
                      {group.hasUnread ? (
                        <span className={styles.unread}>New activity</span>
                      ) : (
                        `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`
                      )}
                      {group.role === 'owner'
                        ? ' · You own it'
                        : group.role === 'moderator'
                          ? ' · You moderate it'
                          : ''}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Stack className={styles.homeFeed}>
          {hasGroups ? (
            <Card>
              <CardBody>
                <PostToGroup
                  groups={groups.map(({ groupId, name }) => ({ groupId, name }))}
                  name={profile.displayName}
                />
              </CardBody>
            </Card>
          ) : null}
          {!hasGroups ? (
            <Card>
              <EmptyState
                art="groups"
                icon="people"
                title="You are not in any group yet"
                tall
                action={
                  <ButtonLink href="/groups/browse" variant="primary">
                    Find open groups
                  </ButtonLink>
                }
              >
                Join an open group, open an invite link someone sent you, or create your own.
              </EmptyState>
            </Card>
          ) : recent.posts.length === 0 ? (
            <Card>
              <EmptyState icon="chat" title="No posts yet">
                Nobody has written in your groups so far. Write the first post above.
              </EmptyState>
            </Card>
          ) : (
            <Feed groupId={null} first={recent} canModerate={false} />
          )}
        </Stack>
        <Stack className={styles.homeSide}>
          <Card>
            <CardHeader title="How you appear" />
            <CardBody>
              <ProfileForm displayName={profile.displayName} isDigestOn={profile.isDigestOn} />
            </CardBody>
          </Card>
          <GrievanceNote />
        </Stack>
      </div>
    </Stack>
  );
}
