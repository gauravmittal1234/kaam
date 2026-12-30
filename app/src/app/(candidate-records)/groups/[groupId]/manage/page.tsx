import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BackLink, Card, CardHeader, EmptyState, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { canModerate, getGroup, getGroupProfile, listGroupReports } from '@/modules/groups';
import {
  GrievanceNote,
  GroupForm,
  groupStyles as styles,
  ReportRow,
} from '@/modules/groups/components';
import { GroupTop } from '../../GroupTop';
import { idFrom } from '../../ids';

export const metadata: Metadata = {
  title: 'Manage group',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function ManageGroupPage({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const user = await requirePageUser('candidate');
  const groupId = idFrom((await params).groupId);
  const group = groupId ? await getGroup(user.id, groupId) : null;
  // Only the owner and moderators. Anyone else, member or not, gets the same 404.
  if (!group?.isMember || !group.role || !canModerate(group.role)) notFound();
  const [reports, { displayName }] = await Promise.all([
    listGroupReports(user.id, group.groupId),
    getGroupProfile(user.id),
  ]);
  return (
    <Stack className={phone.tall}>
      <BackLink href="/groups" label="Groups" />
      <GroupTop userId={user.id} group={group} current="manage" />
      {reports.length > 0 ? (
        <Card>
          <CardHeader title="Reported by members" subtitle="You are not shown who reported it." />
          <ul className={styles.reports} aria-label="Open reports">
            {reports.map((report) => (
              <li key={report.reportId}>
                <ReportRow groupId={group.groupId} report={report} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {group.role === 'owner' ? (
        <GroupForm
          groupId={group.groupId}
          initial={{
            name: group.name,
            description: group.description,
            topics: group.topics,
            joinMode: group.joinMode,
          }}
          memberCount={group.memberCount}
          isParty={group.isParty}
          you={displayName}
        />
      ) : reports.length === 0 ? (
        <Card>
          <EmptyState icon="check" title="Nothing needs you" tall>
            Only the owner can change what the group is called and who can join.
          </EmptyState>
        </Card>
      ) : null}
      <GrievanceNote />
    </Stack>
  );
}
