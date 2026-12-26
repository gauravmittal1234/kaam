import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink, Card, CardHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getGroup, listMembers } from '@/modules/groups';
import { groupStyles as styles, LeaveButton, MemberRow } from '@/modules/groups/components';
import { idFrom } from '../../ids';

export const metadata: Metadata = { title: 'Members', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function MembersPage({ params }: { params: Promise<{ groupId: string }> }) {
  const user = await requirePageUser('candidate');
  const groupId = idFrom((await params).groupId);
  const group = groupId ? await getGroup(user.id, groupId) : null;
  // The members list is for members. An open group's non-members get the same 404.
  if (!group?.isMember || !group.role) notFound();
  const members = await listMembers(user.id, group.groupId);
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={`Members of ${group.name}`}
          subtitle="You see each member’s display name and the date they joined. Nothing else is shown to anyone."
          actions={
            <ButtonLink href={`/groups/${group.groupId}`} variant="quiet" size="sm">
              Back to the group
            </ButtonLink>
          }
        />
        <ul className={styles.list} aria-label="Members">
          {members.map((member) => (
            <li key={member.memberId}>
              <MemberRow groupId={group.groupId} member={member} viewerRole={group.role!} />
            </li>
          ))}
        </ul>
        <div className={styles.section}>
          <p className={styles.small}>
            Blocking a member hides their posts and comments from you. They are not told.
          </p>
          <LeaveButton groupId={group.groupId} isOwner={group.role === 'owner'} />
        </div>
      </Card>
    </div>
  );
}
