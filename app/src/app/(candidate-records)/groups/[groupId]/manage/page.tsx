import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  BackLink,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Frame,
  Icon,
  Stack,
} from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { canModerate, getGroup, listGroupReports } from '@/modules/groups';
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
  const reports = await listGroupReports(user.id, group.groupId);
  return (
    <Stack>
      <BackLink href="/groups" label="Groups" />
      <GroupTop userId={user.id} group={group} current="manage" />
      <Frame
        kind="rail"
        right={
          <div className={styles.aboutGroup}>
            <h2>Reports</h2>
            {reports.length === 0 ? (
              <p className={styles.calm}>
                <Icon name="check" size="sm" />
                No open reports
              </p>
            ) : null}
            <p className={styles.small}>
              What members report appears on this page. You are not shown who reported it.
            </p>
            <GrievanceNote />
          </div>
        }
      >
        {reports.length > 0 ? (
          <Card>
            <CardHeader title="To look at" />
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
          <Card>
            <CardHeader title="Group details" />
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
        ) : reports.length === 0 ? (
          <Card>
            <EmptyState icon="check" title="Nothing needs you" tall>
              Only the owner can change what the group is called and who can join.
            </EmptyState>
          </Card>
        ) : null}
      </Frame>
    </Stack>
  );
}
