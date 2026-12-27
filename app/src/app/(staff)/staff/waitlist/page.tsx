import { Badge, Button, Card, CardBody, CardHeader, Field, SelectField } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import { recordOpened } from '@/modules/staff';
import { KIND_LABEL, listWaitlist, MAX_INVITES, WAITLIST_KINDS } from '@/modules/waitlist';
import {
  deleteWaitlistByEmailAction,
  deleteWaitlistEntryAction,
  inviteWaitlistAction,
} from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Facts } from '../../parts';
import styles from '../../staff.module.css';

const LIMIT = 200;
const GONE = 'The entry is deleted for good. Nobody is told. They can join again.';

export default async function StaffWaitlistPage() {
  const staff = await requireStaff();
  // Names and addresses: who read them is on the record.
  await recordOpened(staff, { action: 'waitlist.open' });
  const { confirmed, unconfirmed, entries, toInvite } = await listWaitlist({ limit: LIMIT });
  return (
    <>
      <Card>
        <CardHeader
          level={1}
          title="Waitlist"
          subtitle={`${confirmed} confirmed, ${unconfirmed} not confirmed yet. Only those who confirmed are listed: anyone could have typed the others.`}
          actions={
            <form action="/staff/waitlist/export" method="post">
              <Button type="submit" size="sm">
                Export confirmed
              </Button>
            </form>
          }
        />
        {entries.length === 0 ? <CardBody>Nobody has confirmed yet.</CardBody> : null}
        <ul className={styles.rows}>
          {entries.map((entry) => (
            <li key={entry.id} className={styles.row} data-testid="waitlist-entry">
              <div className={styles.main}>
                <div className={styles.title}>
                  {entry.name}
                  <Badge>{KIND_LABEL[entry.kind]}</Badge>
                  <Badge tone="green">Confirmed</Badge>
                  {entry.invitedAt ? <Badge tone="indigo">Invited</Badge> : null}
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
          title="Let people in"
          subtitle="Tells the next people in line, by email, that they can sign in. Each person is told once."
        />
        <CardBody>
          <DecisionForm
            action={inviteWaitlistAction}
            values={{}}
            submit="Yes, send the emails"
            confirm={{
              open: 'Invite…',
              text: 'The emails go out at once and cannot be taken back.',
            }}
            about="to the people chosen"
          >
            <SelectField label="Group" name="kind" defaultValue="candidate">
              {WAITLIST_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {`${KIND_LABEL[kind]}: ${toInvite[kind]} waiting`}
                </option>
              ))}
            </SelectField>
            <Field
              label="How many people"
              name="count"
              type="number"
              min={1}
              max={MAX_INVITES}
              hint="Those who confirmed first go first."
              required
            />
          </DecisionForm>
        </CardBody>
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
