import type { Metadata } from 'next';
import { ButtonLink, Card, EmptyState, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { previewInvite, TOPIC_LABEL } from '@/modules/groups';
import { GroupCover, groupStyles as styles, JoinButton, sizeOf } from '@/modules/groups/components';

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
          icon="link"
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
    <Stack className={styles.narrow}>
      <Card className={styles.invited}>
        <GroupCover name={preview.name} topics={preview.topics} />
        <div className={styles.invitedIn}>
          <p>You have been invited to join</p>
          <h1>{preview.name}</h1>
          <p className={styles.small}>
            {[
              preview.isParty ? 'Friends group' : 'Invite only',
              sizeOf(preview.memberCount),
              ...preview.topics.map((topic) => TOPIC_LABEL[topic] ?? topic),
            ].join(' · ')}
          </p>
          {preview.isParty ? (
            <p className={styles.about}>
              A few friends looking for work together. You can show how many pitches you sent each
              week, and read each other’s pages. Both are off until you choose them.
            </p>
          ) : null}
          {preview.description ? <p className={styles.about}>{preview.description}</p> : null}
          {preview.isMember ? (
            <ButtonLink href={`/groups/${preview.groupId}`} variant="primary">
              Open the group
            </ButtonLink>
          ) : (
            <JoinButton groupId={preview.groupId} token={token} />
          )}
          <p className={styles.seen}>
            Members will see your display name and the date you joined. Your employer, pay and email
            are never shown. Only members can read what is posted here; hiring teams cannot. You can
            change your display name on the Groups page.
          </p>
        </div>
      </Card>
    </Stack>
  );
}
