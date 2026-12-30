import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, Badge, Icon, PageHeader } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { SettingsFrame } from '@/modules/accounts/components';
import { DeleteAccount } from './DeleteAccount';
import { Holds, type Held } from './Holds';
import { SignOutButton } from './SignOutButton';
import styles from './account.module.css';

const SINCE = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export interface AccountConnections {
  /** The Gmail their pitches go from. */
  mailbox: { address: string; isEnded: boolean } | null;
  /** The names of the assistants that may use Rolish as them. */
  assistants: string[];
  /** What they have and what is left. Null while there are no plans. */
  plan?: { text: string; isOnPass: boolean } | null;
}

/** The person's own account: who they are to Rolish, what is connected, what is held, the way out. */
export function AccountView({
  email,
  name = null,
  joinedOn,
  kind,
  connections,
  held,
  hasComingBooking = false,
}: {
  email: string;
  name?: string | null;
  joinedOn?: Date;
  kind: AccountKind;
  /** Candidates only. */
  connections?: AccountConnections;
  /** Candidates only: what Rolish holds about them. */
  held?: Held[];
  /** They paid for an insider session that is still to come. */
  hasComingBooking?: boolean;
}) {
  const parts = (
    <div className={styles.page}>
      <header className={styles.who}>
        <Avatar name={name ?? email} size="lg" />
        <div className={styles.text}>
          <h2>{name ?? email}</h2>
          <p>
            {name ? <span>{email}</span> : null}
            {joinedOn ? <span>On Rolish since {SINCE.format(joinedOn)}</span> : null}
          </p>
          <p className={styles.how}>
            <Icon name="lock" size="sm" />A code sent to this address signs you in. There is no
            password to lose.
          </p>
        </div>
        <SignOutButton />
      </header>
      {connections ? (
        <section className={styles.part}>
          <h2>Connected</h2>
          <Connections {...connections} />
        </section>
      ) : null}
      {held ? (
        <section className={styles.part}>
          <div className={styles.partTop}>
            <h2>What Rolish holds about you</h2>
            <a href="/account/download" download className={styles.copy}>
              <Icon name="download" size="sm" />
              Download my data
            </a>
          </div>
          <Holds held={held} />
          <p className={styles.note}>
            The file has your words, not other people’s details. It opens in any text editor.
          </p>
        </section>
      ) : null}
      <section className={styles.leave} data-testid="delete-account">
        <div className={styles.text}>
          <h2>Delete my account</h2>
          <p>You see what goes and what stays before anything happens.</p>
        </div>
        <DeleteAccount
          email={email}
          kind={kind}
          hasComingBooking={hasComingBooking}
          hasPass={connections?.plan?.isOnPass}
        />
      </section>
    </div>
  );
  if (kind === 'hiring')
    return (
      <>
        <PageHeader title="Account" />
        {parts}
      </>
    );
  return (
    <SettingsFrame current="/account" title="Account">
      {parts}
    </SettingsFrame>
  );
}

function Connections({ mailbox, assistants, plan }: AccountConnections) {
  const [first, ...more] = assistants;
  return (
    <ul className={styles.connections} aria-label="Connected to Rolish">
      {plan ? (
        <Connection
          href="/plans"
          mark={<Icon name="rupee" />}
          title="Your plan"
          text={plan.text}
          state={
            <Badge tone={plan.isOnPass ? 'green' : 'neutral'}>
              {plan.isOnPass ? 'Pass' : 'Free'}
            </Badge>
          }
        />
      ) : null}
      <Connection
        href="/preferences#mailbox"
        mark={<Envelope />}
        title="Gmail"
        text={mailbox ? mailbox.address : 'Send pitches from your own address'}
        state={
          mailbox ? (
            <Badge tone={mailbox.isEnded ? 'amber' : 'green'}>
              {mailbox.isEnded ? 'Reconnect' : 'Connected'}
            </Badge>
          ) : null
        }
      />
      <Connection
        href="/connect-ai"
        mark={<Icon name="plug" />}
        title="Connect your AI"
        text={
          first
            ? `${first}${more.length > 0 ? ` and ${more.length} more` : ''}`
            : 'Ask it about your job hunt. It never sends.'
        }
        state={first ? <Badge tone="green">Connected</Badge> : null}
      />
    </ul>
  );
}

function Connection({
  href,
  mark,
  title,
  text,
  state,
}: {
  href: string;
  mark: ReactNode;
  title: string;
  text: string;
  /** Null: not connected. */
  state: ReactNode;
}) {
  return (
    <li>
      <span className={styles.mark} data-on={state ? '' : undefined}>
        {mark}
      </span>
      <div className={styles.text}>
        <Link href={href}>{title}</Link>
        <p>{text}</p>
      </div>
      {state ?? <span className={styles.setUp}>Set up</span>}
      <Icon name="next" size="sm" />
    </li>
  );
}

function Envelope() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className={styles.envelope}>
      <path d="M4 6h16v12H4zM4 7l8 6 8-6" />
    </svg>
  );
}
