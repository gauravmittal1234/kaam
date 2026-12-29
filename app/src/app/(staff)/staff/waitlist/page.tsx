import { Avatar, Badge, Button, Card, Field, PageHeader, Stack } from '@/components/ui';
import { getConfig } from '@/lib/config';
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
  const isPrivate = getConfig().invitedEmails !== null;
  return (
    <Stack>
      <PageHeader
        title="Waitlist"
        subtitle={
          unconfirmed > 0
            ? `${confirmed} confirmed. ${unconfirmed} not confirmed yet, so not listed.`
            : `${confirmed} confirmed.`
        }
        actions={
          <>
            <DecisionForm
              action={deleteWaitlistByEmailAction}
              values={{}}
              submit="Yes, delete it"
              variant="ghost"
              confirm={{
                open: 'Delete by address…',
                title: 'Delete the entry of an address?',
                text: `For someone who wrote to us. ${GONE} Answer them that it is done.`,
                isDestructive: true,
              }}
              about="for this address"
            >
              <Field label="Email" name="email" type="email" autoComplete="off" required />
            </DecisionForm>
            <form action="/staff/waitlist/export" method="post">
              <Button type="submit" size="sm">
                Export confirmed
              </Button>
            </form>
          </>
        }
      />
      {isPrivate ? (
        <p className={styles.pager}>
          Rolish is private, so only people whose address is in INVITED_EMAILS can be told. Add the
          address there first, then invite them here.
        </p>
      ) : null}
      <ul className={styles.lines} aria-label="People to invite">
        {WAITLIST_KINDS.map((kind) => (
          <li key={kind} data-testid={`to-invite-${kind}`}>
            <p>
              <strong>{toInvite[kind].toLocaleString('en-IN')}</strong>
              <span>{KIND_LABEL[kind]}, not invited yet</span>
            </p>
            {toInvite[kind] > 0 ? (
              <DecisionForm
                action={inviteWaitlistAction}
                values={{ kind }}
                submit="Yes, send the emails"
                confirm={{
                  open: 'Invite…',
                  title: `Invite the next in line: ${KIND_LABEL[kind]}`,
                  text: 'Each is told once, by email, that they can sign in. Those who confirmed first go first. The emails go out at once and cannot be taken back.',
                }}
                about={KIND_LABEL[kind]}
              >
                <Field
                  label="How many people"
                  name="count"
                  type="number"
                  min={1}
                  max={Math.min(MAX_INVITES, toInvite[kind])}
                  defaultValue={Math.min(10, toInvite[kind])}
                  required
                />
              </DecisionForm>
            ) : null}
          </li>
        ))}
      </ul>
      {entries.length === 0 ? (
        <NoneWaiting>Nobody has confirmed yet.</NoneWaiting>
      ) : (
        <Card className={styles.short}>
          <Table label="Confirmed entries" columns={['Person', 'Wants', 'Agreed', 'State', '']}>
            {entries.map((entry) => (
              <tr key={entry.id} data-testid="waitlist-entry">
                <Cell kind="main">
                  <div className={styles.record}>
                    <Avatar name={entry.name || entry.email} />
                    <span>
                      <strong>{entry.name || entry.email}</strong>
                      <small>{entry.name ? entry.email : 'Asked for an invite'}</small>
                    </span>
                  </div>
                </Cell>
                <Cell>
                  <span>
                    {KIND_LABEL[entry.kind]} {entry.wanted ? <small>{entry.wanted}</small> : null}
                  </span>
                </Cell>
                <Cell label="Agreed">
                  <time title={`Notice ${entry.noticeVersion}`}>
                    {formatWhen(entry.consentedAt)}
                  </time>
                </Cell>
                <Cell>
                  {entry.invitedAt ? (
                    <Badge tone="indigo">Invited</Badge>
                  ) : (
                    <Badge tone="green">Confirmed</Badge>
                  )}
                </Cell>
                <Cell kind="actions">
                  <DecisionForm
                    action={deleteWaitlistEntryAction}
                    values={{ entryId: entry.id }}
                    submit="Yes, delete it"
                    variant="ghost"
                    confirm={{
                      open: 'Delete…',
                      title: `Delete the entry of ${entry.name || entry.email}?`,
                      text: GONE,
                      isDestructive: true,
                    }}
                    about={`entry ${entry.id}`}
                  />
                </Cell>
              </tr>
            ))}
          </Table>
          {entries.length === LIMIT ? (
            <p className={styles.pager}>
              The newest {LIMIT} are shown. The export has everyone who confirmed.
            </p>
          ) : null}
        </Card>
      )}
    </Stack>
  );
}
