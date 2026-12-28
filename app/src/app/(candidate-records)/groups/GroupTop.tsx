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

/** The top of a group for somebody in it: faces, tabs and, for whoever runs it, inviting. */
export async function GroupTop({
  userId,
  group,
  current,
}: {
  userId: number;
  group: GroupView;
  current: 'posts' | 'members' | 'manage';
}) {
  const moderates = group.role !== null && canModerate(group.role);
  const [members, invites, reports] = await Promise.all([
    listMembers(userId, group.groupId),
    moderates ? listInvites(userId, group.groupId) : [],
    moderates ? listGroupReports(userId, group.groupId) : [],
  ]);
  return (
    <GroupHead
      group={group}
      faces={members.map((member) => member.displayName)}
      current={current}
      canManage={moderates}
      reports={reports.length}
      actions={
        group.isParty ? (
          moderates && group.memberCount < PARTY_MAX_MEMBERS ? (
            <PartyInvite
              groupId={group.groupId}
              name={group.name}
              appUrl={getConfig().appUrl}
              hasLink={invites.some((invite) => invite.isLive)}
              isMain={group.memberCount === 1}
            />
          ) : undefined
        ) : moderates ? (
          <InviteButton groupId={group.groupId} invites={invites} appUrl={getConfig().appUrl} />
        ) : undefined
      }
    />
  );
}
