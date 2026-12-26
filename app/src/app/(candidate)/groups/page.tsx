import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, ButtonLink, Card, CardHeader, EmptyState, Icon } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getGroupProfile, listMyGroups, listRecentPosts } from '@/modules/groups';
import {
  Feed,
  GrievanceNote,
  groupStyles as styles,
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
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title="Groups"
          subtitle="Candidates sharing roles, interview notes and advice with each other. Hiring teams cannot see groups."
          actions={
            <>
              <ButtonLink href="/groups/browse" variant="quiet" size="sm">
                Find open groups
              </ButtonLink>
              <ButtonLink href="/groups/new" variant="primary" size="sm">
                <Icon name="plus" size="sm" />
                Create a group
              </ButtonLink>
            </>
          }
        />
        {groups.length === 0 ? (
          <EmptyState
            title="You are not in any group yet"
            action={
              <ButtonLink href="/groups/browse" variant="outline">
                Find open groups
              </ButtonLink>
            }
          >
            Join an open group, open an invite link someone sent you, or create your own.
          </EmptyState>
        ) : (
          <ul className={styles.list} aria-label="Your groups">
            {groups.map((group) => (
              <li key={group.groupId} data-testid="my-group">
                <div className={styles.row}>
                  {group.hasUnread ? <span className={styles.dot} aria-hidden="true" /> : null}
                  <Link className={styles.groupName} href={`/groups/${group.groupId}`}>
                    {group.name}
                  </Link>
                </div>
                <div className={styles.badges}>
                  {group.hasUnread ? <Badge tone="indigo">New activity</Badge> : null}
                  <Badge>{group.joinMode === 'open' ? 'Open' : 'Invite only'}</Badge>
                  {group.role !== 'member' ? (
                    <Badge>{group.role === 'owner' ? 'You own it' : 'You moderate it'}</Badge>
                  ) : null}
                  <Badge>
                    {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                  </Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {groups.length > 0 ? (
        <Card>
          <CardHeader
            title="Recent posts in your groups"
            subtitle="Newest first. Reload the page to see new posts."
          />
          {recent.posts.length === 0 ? (
            <EmptyState title="No posts yet" headingLevel={3}>
              Open a group and write the first one.
            </EmptyState>
          ) : (
            <Feed groupId={null} first={recent} canModerate={false} />
          )}
        </Card>
      ) : null}
      <Card>
        <CardHeader
          title="How you appear in groups"
          subtitle="Members see your display name and the date you joined. Nothing else."
        />
        <div className={styles.section}>
          <ProfileForm
            key={profile.displayName}
            displayName={profile.displayName}
            isDigestOn={profile.isDigestOn}
          />
        </div>
        <GrievanceNote />
      </Card>
    </div>
  );
}
