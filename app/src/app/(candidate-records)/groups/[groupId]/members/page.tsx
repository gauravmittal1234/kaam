import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, Frame, PageHeader } from '@/components/ui';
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
    <Frame kind="single">
      <PageHeader
        back={{ href: `/groups/${group.groupId}`, label: group.name }}
        title="Members"
        subtitle="Everyone sees each member’s display name and the date they joined, and nothing else."
      />
      <Card>
        <ul className={styles.members} aria-label="Members">
          {members.map((member) => (
            <li key={member.memberId}>
              <MemberRow groupId={group.groupId} member={member} viewerRole={group.role!} />
            </li>
          ))}
        </ul>
      </Card>
      <p className={styles.small}>
        Blocking a member hides their posts and comments from you. They are not told.
      </p>
      <div>
        <LeaveButton groupId={group.groupId} isOwner={group.role === 'owner'} />
      </div>
    </Frame>
  );
}
