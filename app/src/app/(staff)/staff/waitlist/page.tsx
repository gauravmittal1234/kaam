import { Badge, Button, Card, CardBody, CardHeader, Field } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { listWaitlist, type WaitlistEntry } from '@/modules/waitlist';
import { deleteWaitlistByEmailAction, deleteWaitlistEntryAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Facts } from '../../parts';
import styles from '../../staff.module.css';

const LIMIT = 200;
const KIND: Record<WaitlistEntry['kind'], string> = {
  candidate: 'Job seeker',
  hiring: 'Hiring',
  insider: 'Insider',
};
const GONE = 'The entry is deleted for good. Nobody is told. They can join again.';

export default async function StaffWaitlistPage() {
  await requireStaff();
  const { confirmed, unconfirmed, entries } = await listWaitlist({ limit: LIMIT });
  return (
    <>
      <Card>
        <CardHeader
          level={1}
          title="Waitlist"
          subtitle={`${confirmed} confirmed, ${unconfirmed} not confirmed yet. Write only to people who confirmed.`}
          actions={
            <form action="/staff/waitlist/export" method="post">
              <Button type="submit" size="sm">
                Export confirmed
              </Button>
            </form>
          }
        />
        {entries.length === 0 ? <CardBody>Nobody yet.</CardBody> : null}
        <ul className={styles.rows}>
          {entries.map((entry) => (
            <li key={entry.id} className={styles.row} data-testid="waitlist-entry">
              <div className={styles.main}>
                <div className={styles.title}>
                  {entry.name}
                  <Badge>{KIND[entry.kind]}</Badge>
                  <Badge tone={entry.confirmedAt ? 'green' : 'neutral'}>
                    {entry.confirmedAt ? 'Confirmed' : 'Not confirmed'}
                  </Badge>
                </div>
                <Facts>
                  <span>{entry.email}</span>
                  {entry.wanted ? <span>{entry.wanted}</span> : null}
                  <span>Agreed {formatWhen(entry.consentedAt)}</span>
                  <span>Notice {entry.noticeVersion}</span>
                </Facts>
              </div>
              <div className={styles.side}>
                <DecisionForm
                  action={deleteWaitlistEntryAction}
                  values={{ entryId: entry.id }}
                  submit="Yes, delete it"
                  confirm={{ open: 'Delete…', text: GONE }}
                  about={`entry ${entry.id}`}
                />
              </div>
            </li>
          ))}
        </ul>
        {entries.length === LIMIT ? (
          <div className={styles.pager}>
            The newest {LIMIT} are shown. The export has everyone who confirmed.
          </div>
        ) : null}
      </Card>
      <Card>
        <CardHeader
          title="Delete by address"
          subtitle="For someone who wrote to us. Answer them that it is done."
        />
        <CardBody>
          <DecisionForm
            action={deleteWaitlistByEmailAction}
            values={{}}
            submit="Yes, delete it"
            confirm={{ open: 'Delete by address…', text: GONE }}
            about="for this address"
          >
            <Field label="Email" name="email" type="email" autoComplete="off" required />
          </DecisionForm>
        </CardBody>
      </Card>
    </>
  );
}
