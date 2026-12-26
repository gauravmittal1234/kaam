import { ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import { NOTE_TEXT } from '../notes';
import type { MailboxNote } from '../types';
import { ConnectButton, DisconnectButton } from './MailboxControls';
import styles from './mailbox.module.css';

/** What Google asks for and what Rolish does with it, said before anyone presses Connect. */
export function ConnectPanel({
  returnTo,
  address,
  title,
}: {
  /** The page to come back to. */
  returnTo: string;
  /** Set when a mailbox was connected and Google has ended it. */
  address?: string | null;
  title?: string;
}) {
  return (
    <div className={styles.panel} data-testid="connect-panel">
      <h3>{title ?? (address ? 'Reconnect your Gmail' : 'Connect your Gmail to send')}</h3>
      {address ? (
        <p className={styles.text}>
          Google has ended the connection to {address}. This happens when you change your password
          or remove the access, and every 7 days while Rolish is in Google’s testing mode. Nothing
          is sent and no replies are read until you reconnect it.
        </p>
      ) : (
        <p className={styles.text}>
          Your emails go from your own address, and replies come to your own inbox.
        </p>
      )}
      <ul className={styles.points}>
        <li>
          Google will say that Rolish can read all of your email. Google offers no narrower
          permission for reading replies.
        </li>
        <li>Rolish opens only the threads it started for you. It does not read the rest.</li>
        <li>Nothing is sent until you press Send on a text you approved.</li>
        <li>
          On Google’s screen, tick both boxes: sending email, and reading email. Rolish needs both.
        </li>
      </ul>
      <div className={styles.row}>
        <ConnectButton returnTo={returnTo}>
          {address ? 'Reconnect Gmail' : 'Connect Gmail'}
        </ConnectButton>
      </div>
      <p className={styles.small}>You can disconnect at any time in Preferences.</p>
    </div>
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
            <div>
              <p className={styles.address} data-testid="mailbox-address">
                {address}
              </p>
              <p className={styles.small}>Gmail, connected on {connectedOn}</p>
            </div>
            <p className={styles.text}>
              Emails you approve and send go from this address. Rolish opens only the threads it
              started here.
            </p>
            <div className={styles.row}>
              <DisconnectButton address={address!} />
            </div>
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
