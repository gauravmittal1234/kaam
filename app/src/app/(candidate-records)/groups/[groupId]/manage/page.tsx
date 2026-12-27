import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, CardBody, CardHeader, Frame, PageHeader } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { canModerate, getGroup, listGroupReports, listInvites } from '@/modules/groups';
import {
  GrievanceNote,
  GroupForm,
  groupStyles as styles,
  InviteLinks,
  ReportRow,
} from '@/modules/groups/components';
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
  const [reports, invites] = await Promise.all([
    listGroupReports(user.id, group.groupId),
    listInvites(user.id, group.groupId),
  ]);
  return (
    <Frame kind="single">
      <PageHeader
        back={{ href: `/groups/${group.groupId}`, label: group.name }}
        title="Manage group"
      />
      <Card>
        <CardHeader
          title="Invite links"
          subtitle="Send a link to someone you want in the group. You can turn a link off at any time."
        />
        <CardBody>
          <InviteLinks groupId={group.groupId} invites={invites} appUrl={getConfig().appUrl} />
        </CardBody>
      </Card>
      <Card>
        <CardHeader
          title={reports.length === 0 ? 'No open reports' : 'Reports'}
          subtitle={
            reports.length === 0
              ? 'When a member reports a post, a comment or another member, it appears here.'
              : 'What members have reported. You are not shown who reported it.'
          }
        />
        {reports.length > 0 ? (
          <ul className={styles.reports} aria-label="Open reports">
            {reports.map((report) => (
              <li key={report.reportId}>
                <ReportRow groupId={group.groupId} report={report} />
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      {group.role === 'owner' ? (
        <Card>
          <CardHeader title="Group details" subtitle="Only the owner can change these." />
          <CardBody>
            <GroupForm
              groupId={group.groupId}
              initial={{
                name: group.name,
                description: group.description,
                topics: group.topics,
                joinMode: group.joinMode,
              }}
            />
          </CardBody>
        </Card>
      ) : null}
      <GrievanceNote />
    </Frame>
  );
}
