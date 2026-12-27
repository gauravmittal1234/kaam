import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, Card, Popover, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getGroup, listMembers } from '@/modules/groups';
import { groupStyles as styles, LeaveButton, MemberRow } from '@/modules/groups/components';
import { GroupTop } from '../../GroupTop';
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
    <Stack>
      <BackLink href="/groups" label="Groups" />
      <GroupTop userId={user.id} group={group} current="members" />
      <Card>
        <div className={styles.membersHead}>
          <h2>Members</h2>
          <Popover label="Who sees what" icon="eye">
            <p>
              Everyone sees each member’s display name and the date they joined, and nothing else.
            </p>
            <p>Blocking a member hides their posts and comments from you. They are not told.</p>
          </Popover>
        </div>
        <ul className={styles.members} aria-label="Members">
          {members.map((member) => (
            <li key={member.memberId}>
              <MemberRow groupId={group.groupId} member={member} viewerRole={group.role!} />
            </li>
          ))}
        </ul>
      </Card>
      <div>
        <LeaveButton groupId={group.groupId} isOwner={group.role === 'owner'} />
      </div>
    </Stack>
  );
}
