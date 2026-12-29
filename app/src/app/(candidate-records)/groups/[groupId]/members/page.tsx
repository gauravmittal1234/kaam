import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, Card, DrawerButton, Frame, Icon, Stack } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getGroup, getGroupProfile, listMembers } from '@/modules/groups';
import {
  AsOthersSee,
  groupStyles as styles,
  LeaveButton,
  MemberRow,
  ProfileForm,
} from '@/modules/groups/components';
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
  const [members, profile] = await Promise.all([
    listMembers(user.id, group.groupId),
    getGroupProfile(user.id),
  ]);
  const role = group.role;
  const running = members.filter((member) => member.role !== 'member');
  const others = members.filter((member) => member.role === 'member');
  const list = (title: string, people: typeof members) =>
    people.length > 0 ? (
      <section className={styles.membersPart}>
        <h2>{title}</h2>
        <ul className={styles.members} aria-label={title}>
          {people.map((member) => (
            <li key={member.memberId}>
              <MemberRow groupId={group.groupId} member={member} viewerRole={role} />
            </li>
          ))}
        </ul>
      </section>
    ) : null;
  return (
    <Stack>
      <BackLink href="/groups" label="Groups" />
      <GroupTop userId={user.id} group={group} current="members" />
      <Frame
        kind="rail"
        right={
          <Card className={styles.sideCard}>
            <h2>How others see you</h2>
            <AsOthersSee
              name={profile.displayName}
              line={role === 'owner' ? 'Runs the group' : 'Member'}
            />
            <div>
              <DrawerButton label="Change it" title="How you appear">
                <ProfileForm displayName={profile.displayName} isDigestOn={profile.isDigestOn} />
              </DrawerButton>
            </div>
            <ul className={styles.facts}>
              <li>
                <Icon name="eye" size="sm" />
                Everyone here sees your display name and the date you joined, and nothing else.
              </li>
              <li>
                <Icon name="lock" size="sm" />
                Blocking a member hides their posts and comments from you. They are not told.
              </li>
            </ul>
            <LeaveButton groupId={group.groupId} isOwner={role === 'owner'} />
          </Card>
        }
      >
        <Card>
          {list(running.length === 1 ? 'Runs the group' : 'Run the group', running)}
          {list('Members', others)}
        </Card>
      </Frame>
    </Stack>
  );
}
