import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Frame,
  PageHeader,
  SelectField,
} from '@/components/ui';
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
import { Cell, NoneWaiting, Table } from '../../parts';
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
      <PageHeader
        title="Waitlist"
        subtitle={`${confirmed} confirmed, ${unconfirmed} not confirmed yet. Only those who confirmed are listed: anyone could have typed the others.`}
        actions={
          <form action="/staff/waitlist/export" method="post">
            <Button type="submit">Export confirmed</Button>
          </form>
        }
      />
      <Frame
        kind="rail"
        right={
          <>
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
        }
      >
        {entries.length === 0 ? (
          <NoneWaiting>Nobody has confirmed yet.</NoneWaiting>
        ) : (
          <Card>
            <Table label="Confirmed entries" columns={['Person', 'Wants', 'Agreed', 'State', '']}>
              {entries.map((entry) => (
                <tr key={entry.id} data-testid="waitlist-entry">
                  <Cell>
                    <span>
                      <strong>{entry.name}</strong>
                      <small>{entry.email}</small>
                    </span>
                  </Cell>
                  <Cell label="Wants">
                    <span>
                      {KIND_LABEL[entry.kind]}
                      {entry.wanted ? <small>{entry.wanted}</small> : null}
                    </span>
                  </Cell>
                  <Cell label="Agreed">
                    <span>
                      {formatWhen(entry.consentedAt)}
                      <small>Notice {entry.noticeVersion}</small>
                    </span>
                  </Cell>
                  <Cell label="State">
                    <div className={styles.badges}>
                      <Badge tone="green">Confirmed</Badge>
                      {entry.invitedAt ? <Badge tone="indigo">Invited</Badge> : null}
                    </div>
                  </Cell>
                  <Cell>
                    <DecisionForm
                      action={deleteWaitlistEntryAction}
                      values={{ entryId: entry.id }}
                      submit="Yes, delete it"
                      confirm={{ open: 'Delete…', text: GONE }}
                      about={`entry ${entry.id}`}
                    />
                  </Cell>
                </tr>
              ))}
            </Table>
            {entries.length === LIMIT ? (
              <div className={styles.pager}>
                The newest {LIMIT} are shown. The export has everyone who confirmed.
              </div>
            ) : null}
          </Card>
        )}
      </Frame>
    </>
  );
}
