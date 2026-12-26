import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Badge, ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { canModerate, getGroup, listFeed, markGroupRead, TOPIC_LABEL } from '@/modules/groups';
import { Composer, Feed, groupStyles as styles, JoinButton } from '@/modules/groups/components';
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

  const about = (
    <div className={styles.section}>
      {group.description ? <p className={styles.text}>{group.description}</p> : null}
      <div className={styles.badges}>
        <Badge>{group.joinMode === 'open' ? 'Open' : 'Invite only'}</Badge>
        <Badge>
          {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
        </Badge>
        {group.topics.map((topic) => (
          <Badge key={topic}>{TOPIC_LABEL[topic] ?? topic}</Badge>
        ))}
      </div>
    </div>
  );

  if (!group.isMember) {
    // An open group, seen by a candidate who has not joined: what it is, and nothing in it.
    return (
      <div className={styles.stack}>
        <Card>
          <CardHeader
            level={1}
            title={group.name}
            subtitle="An open group. Join to read and write posts."
            actions={
              <ButtonLink href="/groups/browse" variant="quiet" size="sm">
                Open groups
              </ButtonLink>
            }
          />
          {about}
          <div className={styles.section}>
            <div className={styles.row}>
              <JoinButton groupId={group.groupId} />
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const feed = await listFeed(user.id, group.groupId, {});
  await markGroupRead(user.id, group.groupId);
  const moderates = group.role !== null && canModerate(group.role);
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={group.name}
          subtitle="Only members can read this. Hiring teams cannot see groups."
          actions={
            <>
              <ButtonLink href={`/groups/${group.groupId}/members`} variant="quiet" size="sm">
                Members
              </ButtonLink>
              {moderates ? (
                <ButtonLink href={`/groups/${group.groupId}/manage`} variant="quiet" size="sm">
                  Manage
                </ButtonLink>
              ) : null}
            </>
          }
        />
        {about}
        <div className={styles.section}>
          <Composer target={{ kind: 'post', groupId: group.groupId }} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Posts" subtitle="Newest first. Reload the page to see new posts." />
        {feed.posts.length === 0 ? (
          <EmptyState title="No posts yet" headingLevel={3}>
            Write the first one above.
          </EmptyState>
        ) : (
          <Feed groupId={group.groupId} first={feed} canModerate={moderates} />
        )}
      </Card>
    </div>
  );
}
