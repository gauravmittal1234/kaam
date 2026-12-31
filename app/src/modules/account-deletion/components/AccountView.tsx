import Link from 'next/link';
import type { ReactNode } from 'react';
import { Avatar, Badge, ButtonLink, Icon, SheetRow, SheetRows } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import type { AccountKind } from '@/lib/db/schema';
import { SettingsFrame } from '@/modules/accounts/components';
import { ChangeEmail } from './ChangeEmail';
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
  /** False while Rolish sends nothing itself: there is nothing to connect. */
  canConnectMailbox?: boolean;
  /** The names of the assistants that may use Rolish as them. */
  assistants: string[];
  /** What they have and what is left. Null while there are no plans. */
  plan?: { text: string; isOnPass: boolean } | null;
}

/** The person's own account: who they are to Rolish, who sees what, what is connected, the way out. */
export function AccountView({
  email,
  name = null,
  joinedOn,
  kind,
  connections,
  held,
  about,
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
  /** Candidates only: how their profile introduces them. */
  about?: { headline: string | null; place: string | null; hasPhoto: boolean };
  /** They paid for an insider session that is still to come. */
  hasComingBooking?: boolean;
}) {
  const parts = (
    <div className={styles.page}>
      <section className={styles.card} aria-label="You">
        <div className={styles.band} aria-hidden="true" />
        <div className={styles.who}>
          {about?.hasPhoto ? (
            // The person's own picture, read by nobody but them. Nothing for next/image to add.
            // eslint-disable-next-line @next/next/no-img-element
            <img src="/api/resume/photo" alt="" width={96} height={96} className={styles.photo} />
          ) : (
            <Avatar name={name ?? email} size="xl" />
          )}
          <div className={styles.text}>
            {name ? (
              <h2>{name}</h2>
            ) : (
              <>
                <h2>
                  <Link href={kind === 'candidate' ? '/profile' : '/hiring/verify'}>
                    Add your name
                  </Link>
                </h2>
                <p>{email}</p>
              </>
            )}
            {about?.headline ? <p className={styles.headline}>{about.headline}</p> : null}
            <p className={`${styles.small} ${phone.wide}`}>
              {about?.place ? <span>{about.place}</span> : null}
              {joinedOn ? <span>On Rolish since {SINCE.format(joinedOn)}</span> : null}
            </p>
          </div>
          {kind === 'candidate' && name ? (
            <ButtonLink href="/profile" className={styles.toProfile} aria-label="Edit profile">
              <Icon name="edit" size="sm" />
              <span className={phone.wide}>Edit profile</span>
            </ButtonLink>
          ) : null}
        </div>
      </section>
      {held ? (
        <SheetRows>
          <SheetRow icon="lock" title="Who sees what">
            <section className={styles.part}>
              <h2 className={phone.wide}>Who can see what</h2>
              <Holds held={held} />
            </section>
          </SheetRow>
        </SheetRows>
      ) : null}
      {connections ? (
        <section className={styles.part}>
          <h2 className={phone.wide}>Connected</h2>
          <Connections {...connections} />
        </section>
      ) : null}
      <section className={styles.rest} aria-label="Signing in and leaving">
        <div id="email" className={styles.line}>
          <div className={styles.text}>
            <h2>
              <span className={phone.wide}>Signing in</span>
              <span className={phone.phone}>Sign-in code goes to</span>
            </h2>
            <p>
              <span className={phone.wide}>We send a code to </span>
              <b>{email}</b>
              <span className={phone.wide}>. There is no password to lose.</span>
            </p>
          </div>
          <div className={styles.acts}>
            {kind === 'candidate' ? <ChangeEmail email={email} /> : null}
            <SignOutButton />
          </div>
        </div>
        {held ? (
          <div className={styles.line}>
            <div className={styles.text}>
              <h2>A copy of your data</h2>
              <p className={phone.wide}>
                Your own words, not other people’s details. It opens in any text editor.
              </p>
            </div>
            <a href="/account/download" download className={styles.copy}>
              <Icon name="download" size="sm" />
              Download<span className="visually-hidden"> my data</span>
            </a>
          </div>
        ) : null}
        <div id="delete" className={styles.line} data-testid="delete-account">
          <div className={styles.text}>
            <h2>Delete my account</h2>
            <p className={phone.wide}>You see what goes and what stays before anything happens.</p>
          </div>
          <DeleteAccount
            email={email}
            kind={kind}
            hasComingBooking={hasComingBooking}
            hasPass={connections?.plan?.isOnPass}
          />
        </div>
      </section>
    </div>
  );
  // Its title and tabs are the frame's.
  if (kind === 'hiring') return parts;
  return (
    <SettingsFrame current="/account" title="Account">
      {parts}
    </SettingsFrame>
  );
}

function Connections({ mailbox, canConnectMailbox = true, assistants, plan }: AccountConnections) {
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
      {mailbox || canConnectMailbox ? (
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
      ) : null}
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
        <p className={phone.wide}>{text}</p>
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
