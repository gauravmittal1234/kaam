import { ButtonLink, PageHeader, Stack, Tabs } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listStaffActions, listStaffActors } from '@/modules/staff';
import { DayLog, LOG_AREAS } from '../../ActionLog';
import { parsePageId } from '../../format';
import { NoneWaiting } from '../../parts';
import { PersonFilter } from '../../PersonFilter';
import styles from '../../staff.module.css';

const PAGE = 50;

export default async function StaffLogPage({ searchParams }: PageProps<'/staff/log'>) {
  await requireStaff();
  const query = await searchParams;
  const before = parsePageId(query.before);
  const person = parsePageId(query.by);
  const area = LOG_AREAS.find(({ key }) => key === query.about);
  const [rows, people] = await Promise.all([
    listStaffActions({
      limit: PAGE,
      beforeId: before ?? undefined,
      staffMemberId: person ?? undefined,
      areas: area?.areas,
    }),
    listStaffActors(),
  ]);
  const oldest = rows.at(-1);
  const href = (change: { about?: string; before?: number }) => {
    const about = 'about' in change ? change.about : area?.key;
    const next = new URLSearchParams();
    if (about) next.set('about', about);
    if (person) next.set('by', String(person));
    if (change.before) next.set('before', String(change.before));
    return next.size > 0 ? `/staff/log?${next}` : '/staff/log';
  };
  return (
    <Stack>
      <PageHeader
        title="Log"
        subtitle="Everything staff did here. It cannot be changed from the desk."
        actions={
          people.length > 1 ? (
            <PersonFilter people={people} current={person} about={area?.key ?? null} />
          ) : undefined
        }
      />
      <Tabs
        label="About what"
        current={area?.key ?? 'all'}
        options={[
          { value: 'all', label: 'Everything', href: href({ about: undefined }) },
          ...LOG_AREAS.map(({ key, label }) => ({ value: key, label, href: href({ about: key }) })),
        ]}
      />
      {rows.length > 0 ? (
        <DayLog rows={rows} now={new Date()} />
      ) : (
        <NoneWaiting>Nothing {before ? 'more' : 'yet'}.</NoneWaiting>
      )}
      {oldest && rows.length === PAGE ? (
        <div className={styles.older}>
          <ButtonLink href={href({ before: oldest.id })} size="sm" prefetch={false}>
            Show older
          </ButtonLink>
        </div>
      ) : null}
    </Stack>
  );
}
