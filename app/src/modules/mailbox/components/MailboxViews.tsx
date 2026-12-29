import { Badge, ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import { NOTE_TEXT } from '../notes';
import type { MailboxNote } from '../types';
import { ConnectButton, DisconnectButton } from './MailboxControls';
import styles from './mailbox.module.css';

/** What Google asks for and what Rolish does with it, said before anyone presses Connect. */
export function ConnectPanel({
  returnTo,
  address,
  title,
  isInSheet = false,
}: {
  /** The page to come back to. */
  returnTo: string;
  /** Set when a mailbox was connected and Google has ended it. */
  address?: string | null;
  title?: string;
  /** In a sheet the button stands at its foot, always in sight, and there is no drawing. */
  isInSheet?: boolean;
}) {
  return (
    <div className={styles.panel} data-testid="connect-panel">
      {isInSheet ? null : <Between isEnded={Boolean(address)} />}
      <div className={styles.lead}>
        <h3>{title ?? (address ? 'Reconnect your Gmail' : 'Connect your Gmail to send')}</h3>
        {address ? (
          <p>
            Google has ended the connection to {address}. This happens when you change your password
            or remove the access, and every 7 days while Rolish is in Google’s testing mode. Nothing
            is sent and no replies are read until you reconnect it.
          </p>
        ) : (
          <p>Your emails go from your own address, and replies come to your own inbox.</p>
        )}
      </div>
      <ul className={styles.points}>
        <li>
          <Icon name="eye" size="sm" />
          <span>
            Google will say that Rolish can read all of your email. Google offers no narrower
            permission for reading replies.
          </span>
        </li>
        <li>
          <Icon name="shield" size="sm" />
          <span>Rolish opens only the threads it started for you. It does not read the rest.</span>
        </li>
        <li>
          <Icon name="send" size="sm" />
          <span>Nothing is sent until you press Send on a text you approved.</span>
        </li>
      </ul>
      <div className={styles.boxes}>
        <p>
          On Google’s screen, tick both boxes: sending email, and reading email. Rolish needs both.
        </p>
        <div aria-hidden="true">
          {['Send email', 'Read email'].map((text) => (
            <span key={text}>
              <i>
                <Icon name="check" size="sm" />
              </i>
              {text}
            </span>
          ))}
        </div>
      </div>
      {isInSheet ? null : (
        <div className={styles.row}>
          <ConnectButton returnTo={returnTo}>
            {address ? 'Reconnect Gmail' : 'Connect Gmail'}
          </ConnectButton>
          <p className={styles.small}>You can disconnect at any time in Preferences.</p>
        </div>
      )}
    </div>
  );
}

/** Rolish and the mailbox, joined or not. */
function Between({ isEnded }: { isEnded?: boolean }) {
  return (
    <svg
      className={styles.between}
      data-ended={isEnded || undefined}
      viewBox="0 0 168 48"
      width="168"
      height="48"
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="12" data-part="rolish" />
      <circle cx="24" cy="24" r="8" data-part="dot" />
      <path d="M56 24h56" data-part="line" />
      <rect x="120" width="48" height="48" rx="12" data-part="mail" />
      <path d="M132 16h24v17h-24zM132 17l12 9 12-9" data-part="letter" />
    </svg>
  );
}

const GOOD: MailboxNote[] = ['connected', 'disconnected'];

export interface MailboxCardProps {
  state: 'ready' | 'not_connected' | 'needs_reconnect' | 'off';
  address: string | null;
  connectedOn: string | null;
  /** How the last visit to Google, or a disconnect, ended. */
  note: MailboxNote | null;
  /** The page the candidate set out from, to try again or go back to. */
  back: string | null;
}

/** The candidate's mailbox, on Preferences. */
export function MailboxCard({ state, address, connectedOn, note, back }: MailboxCardProps) {
  const isGmail = state !== 'off' && !(state === 'ready' && address === null);
  // An old link must not claim something the mailbox itself contradicts.
  const isStale =
    (note === 'connected' && state !== 'ready') ||
    ((note === 'disconnected' || note === 'not_told') && state !== 'not_connected');
  const shown = isGmail && note && !isStale ? note : null;
  return (
    <Card id="mailbox" data-testid="mailbox-card" data-state={state}>
      <CardHeader title="Your mailbox" subtitle="Where your pitches go from." />
      <div className={styles.section}>
        {shown ? (
          <p
            className={`${styles.notice} ${GOOD.includes(shown) ? styles.good : ''}`}
            role={GOOD.includes(shown) ? 'status' : 'alert'}
            data-testid="mailbox-note"
          >
            <Icon name={GOOD.includes(shown) ? 'check' : 'alert'} size="sm" />
            <span>{NOTE_TEXT[shown]}</span>
          </p>
        ) : null}
        {state === 'off' ? (
          <p className={styles.text}>
            Sending is switched off right now, so there is nothing to connect.
          </p>
        ) : !isGmail ? (
          <p className={styles.text}>
            This is a development build. Your emails go to the development mailbox and never to a
            real person, so there is no Gmail to connect.
          </p>
        ) : state === 'ready' ? (
          <>
            <div className={styles.connected}>
              <div>
                <p className={styles.address} data-testid="mailbox-address">
                  {address}
                </p>
                <p className={styles.small}>Gmail, connected on {connectedOn}</p>
              </div>
              <Badge tone="green">Connected</Badge>
              <DisconnectButton address={address!} />
            </div>
            <p className={styles.small}>
              Emails you approve and send go from this address. Rolish opens only the threads it
              started here.
            </p>
          </>
        ) : (
          <>
            <ConnectPanel returnTo={back ?? '/preferences'} address={address} />
            {address ? (
              <div className={styles.row}>
                <DisconnectButton address={address} />
              </div>
            ) : null}
          </>
        )}
        {isGmail && back ? (
          <div className={styles.row}>
            <ButtonLink href={back} size="sm">
              {back.startsWith('/pitches/') ? 'Back to the pitch' : 'Back to where you were'}
            </ButtonLink>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
