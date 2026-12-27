import { ButtonLink, Card, CardBody, PageHeader } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listStaffActions } from '@/modules/staff';
import { ActionLog } from '../../ActionLog';
import { parsePageId } from '../../format';
import styles from '../../staff.module.css';

const PAGE = 50;

export default async function StaffLogPage({ searchParams }: PageProps<'/staff/log'>) {
  await requireStaff();
  const before = parsePageId((await searchParams).before);
  const rows = await listStaffActions({ limit: PAGE, beforeId: before ?? undefined });
  const oldest = rows.at(-1);
  return (
    <>
      <PageHeader
        title="Log"
        subtitle="Everything staff did here, newest first. It cannot be changed from the desk."
      />
      <Card>
        {rows.length > 0 ? <ActionLog rows={rows} /> : <CardBody>Nothing more.</CardBody>}
        {oldest && rows.length === PAGE ? (
          <div className={styles.pager}>
            <ButtonLink href={`/staff/log?before=${oldest.id}`} size="sm" prefetch={false}>
              Older
            </ButtonLink>
          </div>
        ) : null}
      </Card>
    </>
  );
}
