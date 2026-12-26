import type { Metadata } from 'next';
import { Badge, ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { previewInvite, TOPIC_LABEL } from '@/modules/groups';
import { groupStyles as styles, JoinButton } from '@/modules/groups/components';

export const metadata: Metadata = {
  title: 'Join a group',
  robots: { index: false, follow: false },
  // The address holds the invite: it is not sent on to any other site.
  referrer: 'no-referrer',
};
export const dynamic = 'force-dynamic';

/**
 * Where an invite link lands. Only a signed-in candidate gets this far (the layout sends
 * a hiring account to its own home). A link that is wrong, turned off, out of date, or
 * for a group the person was removed from, shows the same plain message.
 */
export default async function JoinGroupPage({ params }: { params: Promise<{ token: string }> }) {
  const user = await requirePageUser('candidate');
  const { token } = await params;
  const preview = await previewInvite(user.id, token);
  if (!preview) {
    return (
      <Card>
        <EmptyState
          title="This invite link does not work"
          tall
          action={
            <ButtonLink href="/groups" variant="outline">
              Go to your groups
            </ButtonLink>
          }
        >
          It may have been turned off or run out. Ask the person who sent it for a new one.
        </EmptyState>
      </Card>
    );
  }
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={preview.name}
          subtitle="You have been invited to this group. Only its members can read what is posted in it; hiring teams cannot."
        />
        <div className={styles.section}>
          {preview.description ? <p className={styles.text}>{preview.description}</p> : null}
          <div className={styles.badges}>
            <Badge>Invite only</Badge>
            <Badge>
              {preview.memberCount} {preview.memberCount === 1 ? 'member' : 'members'}
            </Badge>
            {preview.topics.map((topic) => (
              <Badge key={topic}>{TOPIC_LABEL[topic] ?? topic}</Badge>
            ))}
          </div>
          <p className={styles.small}>
            Members will see your display name and the date you joined. Your employer, pay and email
            are never shown. You can change your display name on the Groups page.
          </p>
          <div className={styles.row}>
            {preview.isMember ? (
              <ButtonLink href={`/groups/${preview.groupId}`} variant="primary">
                Open the group
              </ButtonLink>
            ) : (
              <JoinButton groupId={preview.groupId} token={token} />
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}
