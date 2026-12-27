import { Badge, type BadgeTone } from '@/components/ui';
import type { StaffActionRow } from '@/modules/staff';
import { formatWhen } from './format';
import { Facts } from './parts';
import styles from './staff.module.css';

const LABEL: Record<string, string> = {
  'company.approve': 'Approved a company',
  'company.unapprove': 'Took back an approval',
  'company.hold': 'Put a company on hold',
  'company.lift_hold': 'Lifted a hold on a company',
  'company.open_people': 'Opened the people of a company',
  'company.remove_person': 'Removed a person from a company',
  'company.let_person_back': 'Let a removed person back',
  'held_company.attached': 'Attached a held name to its company',
  'held_company.created': 'Added a held name as a new company',
  'held_company.refused': 'Refused a held name',
  'group_report.open': 'Opened a group report',
  'group_report.acknowledge': 'Acknowledged a group report',
  'group_report.dismiss': 'Dismissed a group report',
  'group_report.take_down': 'Took down reported content',
  'group_report.remove_member': 'Removed a reported member',
  'insider_session.settle': 'Settled an insider session',
  'insider_session.release': 'Let go of a held insider session',
  'insider_session.adjust': 'Corrected the amounts of an insider session',
  'insider_report.close': 'Closed an insider report',
  'insider.suspend': 'Suspended an insider',
  'insider.lift_suspension': 'Let a suspended insider back',
  'insider.open_reports': 'Opened the insider reports',
  'web_page.take_down': 'Took down a web page',
  'web_page.allow': 'Allowed a web page again',
  'waitlist.open': 'Opened the waitlist',
  'waitlist.export': 'Exported the waitlist',
  'waitlist.invite': 'Invited people from the waitlist',
  'waitlist.delete': 'Deleted a waitlist entry',
};
const OUTCOME: Record<StaffActionRow['outcome'], [string, BadgeTone]> = {
  done: ['Done', 'green'],
  refused: ['Refused', 'amber'],
  failed: ['Failed', 'red'],
  started: ['Not finished', 'red'],
};

export function ActionLog({ rows }: { rows: StaffActionRow[] }) {
  return (
    <ol className={styles.rows}>
      {rows.map((row) => {
        const [outcome, tone] = OUTCOME[row.outcome];
        return (
          <li key={row.id} className={styles.row} data-testid="staff-action">
            <div className={styles.main}>
              <div className={styles.title}>
                {LABEL[row.action] ?? row.action}
                {row.subjectId ? <span className="num">{row.subjectId}</span> : null}
              </div>
              <Facts>
                <span>{row.staffName}</span>
                <time dateTime={row.createdAt.toISOString()}>{formatWhen(row.createdAt)}</time>
                {Object.entries(row.detail).map(([name, value]) => (
                  <span key={name}>
                    {name}: {String(value)}
                  </span>
                ))}
              </Facts>
            </div>
            <div className={styles.side}>
              <Badge tone={tone}>{outcome}</Badge>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
