import { ButtonLink, PageHeader, Stack, Tabs } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listStaffActions, listStaffActors } from '@/modules/staff';
import { DayLog, LOG_AREAS, searchLog } from '../../ActionLog';
import { parsePageId } from '../../format';
import { NoneWaiting, Search } from '../../parts';
import { PersonFilter } from '../../PersonFilter';
import styles from '../../staff.module.css';

const PAGE = 50;

export default async function StaffLogPage({ searchParams }: PageProps<'/staff/log'>) {
  await requireStaff();
  const query = await searchParams;
  const before = parsePageId(query.before);
  const person = parsePageId(query.by);
  const area = LOG_AREAS.find(({ key }) => key === query.about);
  const text = typeof query.find === 'string' ? query.find.trim().slice(0, 120) : '';
  const [rows, people] = await Promise.all([
    listStaffActions({
      limit: PAGE,
      beforeId: before ?? undefined,
      staffMemberId: person ?? undefined,
      areas: area?.areas,
      search: searchLog(text) ?? undefined,
    }),
    listStaffActors(),
  ]);
  const oldest = rows.at(-1);
  const href = (change: { about?: string; before?: number }) => {
    const about = 'about' in change ? change.about : area?.key;
    const next = new URLSearchParams();
    if (about) next.set('about', about);
    if (person) next.set('by', String(person));
    if (text) next.set('find', text);
    if (change.before) next.set('before', String(change.before));
    return next.size > 0 ? `/staff/log?${next}` : '/staff/log';
  };
  return (
    <Stack>
      <PageHeader
        title="Log"
        subtitle="Everything staff did here. It cannot be changed from the desk."
        actions={
          <div className={styles.finds}>
            <Search
              action="/staff/log"
              name="find"
              label="Find by words or a number"
              value={text}
              hidden={{
                ...(area ? { about: area.key } : {}),
                ...(person ? { by: String(person) } : {}),
              }}
            />
            {people.length > 1 ? (
              <PersonFilter
                people={people}
                current={person}
                about={area?.key ?? null}
                find={text}
              />
            ) : null}
          </div>
        }
      />
      <Tabs
        isMenuOnPhone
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
        <NoneWaiting>
          {text ? `Nothing here for “${text}”.` : `Nothing ${before ? 'more' : 'yet'}.`}
        </NoneWaiting>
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
