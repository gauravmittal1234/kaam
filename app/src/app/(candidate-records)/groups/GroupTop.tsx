import { getConfig } from '@/lib/config';
import {
  canModerate,
  PARTY_MAX_MEMBERS,
  listGroupReports,
  listInvites,
  listMembers,
  type GroupView,
} from '@/modules/groups';
import { GroupHead, InviteButton, PartyInvite } from '@/modules/groups/components';

const moderatesIt = (group: GroupView) => group.role !== null && canModerate(group.role);

/** The way to invite, for whoever runs the group. Nothing for anybody else, or when it is full. */
export async function GroupInvite({
  userId,
  group,
  isMain,
}: {
  userId: number;
  group: GroupView;
  /** The one filled button of the page. */
  isMain?: boolean;
}) {
  if (!moderatesIt(group) || (group.isParty && group.memberCount >= PARTY_MAX_MEMBERS)) return null;
  const invites = await listInvites(userId, group.groupId);
  const { appUrl } = getConfig();
  return group.isParty ? (
    <PartyInvite
      groupId={group.groupId}
      name={group.name}
      appUrl={appUrl}
      hasLink={invites.some((invite) => invite.isLive)}
      isMain={isMain}
    />
  ) : (
    <InviteButton groupId={group.groupId} invites={invites} appUrl={appUrl} isMain={isMain} />
  );
}

/** The top of a group for somebody in it: faces, tabs and, for whoever runs it, inviting. */
export async function GroupTop({
  userId,
  group,
  current,
  hasInvite = true,
}: {
  userId: number;
  group: GroupView;
  current: 'posts' | 'members' | 'manage';
  /** The page has the button itself. */
  hasInvite?: boolean;
}) {
  const moderates = moderatesIt(group);
  const [members, reports] = await Promise.all([
    listMembers(userId, group.groupId),
    moderates ? listGroupReports(userId, group.groupId) : [],
  ]);
  return (
    <GroupHead
      group={group}
      faces={members.map((member) => member.displayName)}
      current={current}
      canManage={moderates}
      reports={reports.length}
      actions={hasInvite ? <GroupInvite userId={userId} group={group} /> : undefined}
    />
  );
}
