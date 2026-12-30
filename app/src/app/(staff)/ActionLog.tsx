import Link from 'next/link';
import { Badge, Icon, type BadgeTone, type IconName } from '@/components/ui';
import type { StaffActionRow } from '@/modules/staff';
import { formatTime, formatWhen, groupByDay, parsePageId } from './format';
import styles from './staff.module.css';

const LABEL: Record<string, string> = {
  'company.approve': 'approved company',
  'company.try_board_again': 'let the job board be tried again of company',
  'company.decline': 'declined company',
  'company.unapprove': 'took back the approval of company',
  'company.hold': 'put on hold company',
  'company.lift_hold': 'lifted the hold on company',
  'company.open_people': 'opened the people of company',
  'company.remove_person': 'removed a person from company',
  'company.let_person_back': 'let a removed person back into company',
  'held_company.attached': 'attached to its company the held name',
  'held_company.created': 'added as a new company the held name',
  'held_company.refused': 'refused the held name',
  'group_report.open': 'opened group report',
  'group_report.acknowledge': 'acknowledged group report',
  'group_report.dismiss': 'dismissed group report',
  'group_report.take_down': 'took down the content in group report',
  'group_report.remove_member': 'removed the member in group report',
  'insider_session.settle': 'settled insider session',
  'insider_session.release': 'let go of the held insider session',
  'insider_session.adjust': 'corrected the amounts of insider session',
  'insider_report.close': 'closed insider report',
  'insider.suspend': 'suspended insider',
  'insider.lift_suspension': 'let back insider',
  'insider.open_reports': 'opened the insider reports',
  'web_page.take_down': 'took down web page',
  'web_page.allow': 'allowed again web page',
  'waitlist.open': 'opened the waitlist',
  'waitlist.export': 'exported the waitlist',
  'waitlist.invite': 'invited people from the waitlist',
  'waitlist.delete': 'deleted a waitlist entry',
};

/** What was typed in the log's search: a record's number, or words of what was done. */
export function searchLog(text: string): { actions: string[]; subjectId: number | null } | null {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const only = words.length === 1 ? parsePageId(words[0]) : null;
  return {
    actions: only
      ? []
      : Object.entries(LABEL)
          .filter(([, label]) => words.every((word) => label.includes(word)))
          .map(([action]) => action),
    subjectId: only,
  };
}

/** The parts of the desk, by the first words of what was done there. */
export const LOG_AREAS: { key: string; label: string; areas: string[]; icon: IconName }[] = [
  { key: 'groups', label: 'Groups', areas: ['group_report'], icon: 'flag' },
  { key: 'companies', label: 'Companies', areas: ['company', 'held_company'], icon: 'briefcase' },
  {
    key: 'insiders',
    label: 'Insiders',
    areas: ['insider', 'insider_session', 'insider_report'],
    icon: 'people',
  },
  { key: 'pages', label: 'Web pages', areas: ['web_page'], icon: 'link' },
  { key: 'waitlist', label: 'Waitlist', areas: ['waitlist'], icon: 'user' },
];

/** Only what did not simply work is worth a badge. */
const OUTCOME: Record<StaffActionRow['outcome'], [string, BadgeTone] | null> = {
  done: null,
  refused: ['Refused', 'amber'],
  failed: ['Failed', 'red'],
  started: ['Not finished', 'red'],
};

const HREF: Record<string, (id: number) => string> = {
  company: (id) => `/staff/companies/${id}`,
  group_report: (id) => `/staff/groups/${id}`,
  insider_session: (id) => `/staff/insiders/sessions/${id}`,
};

const inWords = (value: string) => value.replaceAll('_', ' ');

/** One line for each: who, what, to which record, with the choice they made. */
function Line({ row, hasDay }: { row: StaffActionRow; hasDay?: boolean }) {
  const outcome = OUTCOME[row.outcome];
  const area = LOG_AREAS.find(({ areas }) => areas.includes(row.action.split('.')[0] ?? ''));
  const href =
    row.subjectId && row.subjectType && row.action !== 'waitlist.delete'
      ? HREF[row.subjectType]?.(row.subjectId)
      : undefined;
  const detail = Object.entries(row.detail)
    .map(([name, value]) => `${inWords(name)}: ${inWords(String(value))}`)
    .join(' · ');
  return (
    <li data-testid="staff-action">
      <span className={styles.logIcon}>
        <Icon name={area?.icon ?? 'text'} size="sm" />
      </span>
      <p>
        <b>{row.staffName}</b> {LABEL[row.action] ?? inWords(row.action)}{' '}
        {row.subjectId ? (
          href ? (
            <Link href={href} prefetch={false}>
              {row.subjectId}
            </Link>
          ) : (
            <span>{row.subjectId}</span>
          )
        ) : null}
        {detail ? <small>{detail}</small> : null}
      </p>
      {outcome ? <Badge tone={outcome[1]}>{outcome[0]}</Badge> : null}
      <time dateTime={row.createdAt.toISOString()} title={formatWhen(row.createdAt)}>
        {hasDay ? formatWhen(row.createdAt) : formatTime(row.createdAt)}
      </time>
    </li>
  );
}

/** The newest few, each with its day. */
export function ActionLog({ rows }: { rows: StaffActionRow[] }) {
  return (
    <ol className={styles.log} aria-label="Staff actions">
      {rows.map((row) => (
        <Line key={row.id} row={row} hasDay />
      ))}
    </ol>
  );
}

/** The record itself, a heading for each day. */
export function DayLog({ rows, now }: { rows: StaffActionRow[]; now: Date }) {
  return groupByDay(rows, now).map(({ day, label, items }) => (
    <section key={day} className={styles.logDay} aria-label={label}>
      <h2>{label}</h2>
      <ol className={styles.log}>
        {items.map((row) => (
          <Line key={row.id} row={row} />
        ))}
      </ol>
    </section>
  ));
}
