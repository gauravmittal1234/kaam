import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, Badge, Card, Frame, Icon, PageHeader } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { SettingsFrame } from '@/modules/accounts/components';
import { DeleteAccount } from './DeleteAccount';
import { SignOutButton } from './SignOutButton';
import styles from './account.module.css';

export interface AccountConnections {
  /** The Gmail their pitches go from. */
  mailbox: { address: string; isEnded: boolean } | null;
  /** The names of the assistants that may use Rolish as them. */
  assistants: string[];
  /** What they have and what is left. Null while there are no plans. */
  plan?: { text: string; isOnPass: boolean } | null;
}

/** The person's own account: who they are signed in as, what is connected, and the way out. */
export function AccountView({
  email,
  name = null,
  kind,
  connections,
  hasComingBooking = false,
}: {
  email: string;
  name?: string | null;
  kind: AccountKind;
  /** Candidates only. */
  connections?: AccountConnections;
  /** They paid for an insider session that is still to come. */
  hasComingBooking?: boolean;
}) {
  const parts = (
    <Card className={styles.account}>
      <div className={styles.band} aria-hidden="true" />
      <div className={styles.who}>
        <Avatar name={name ?? email} size="lg" />
        <div className={styles.text}>
          {name ? <p className={styles.name}>{name}</p> : null}
          <p className={name ? styles.quiet : styles.name}>{email}</p>
        </div>
        <SignOutButton />
      </div>
      <p className={styles.how}>
        <Icon name="lock" size="sm" />
        You sign in with a code sent to this address. There is no password to lose.
      </p>
      {connections ? <Connections {...connections} /> : null}
      <div className={styles.leave} data-testid="delete-account">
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
      </div>
    </Card>
  );
  if (kind === 'hiring')
    return (
      <Frame kind="single">
        <PageHeader title="Account" />
        {parts}
      </Frame>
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
