import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink, Card, CardHeader, EmptyState } from '@/components/ui';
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
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={`Manage ${group.name}`}
          subtitle="For the group’s owner and moderators."
          actions={
            <ButtonLink href={`/groups/${group.groupId}`} variant="quiet" size="sm">
              Back to the group
            </ButtonLink>
          }
        />
      </Card>
      <Card>
        <CardHeader
          title="Reports"
          subtitle="What members have reported. You are not shown who reported it."
        />
        {reports.length === 0 ? (
          <EmptyState title="No open reports" headingLevel={3}>
            When a member reports a post, a comment or another member, it appears here.
          </EmptyState>
        ) : (
          <ul className={styles.list} aria-label="Open reports">
            {reports.map((report) => (
              <li key={report.reportId}>
                <ReportRow groupId={group.groupId} report={report} />
              </li>
            ))}
          </ul>
        )}
        <GrievanceNote />
      </Card>
      <Card>
        <CardHeader
          title="Invite links"
          subtitle="Send a link to someone you want in the group. You can turn a link off at any time."
        />
        <div className={styles.section}>
          <InviteLinks groupId={group.groupId} invites={invites} appUrl={getConfig().appUrl} />
        </div>
      </Card>
      {group.role === 'owner' ? (
        <Card>
          <CardHeader title="Group details" subtitle="Only the owner can change these." />
          <div className={styles.section}>
            <GroupForm
              groupId={group.groupId}
              initial={{
                name: group.name,
                description: group.description,
                topics: group.topics,
                joinMode: group.joinMode,
              }}
            />
          </div>
        </Card>
      ) : null}
    </div>
  );
}
