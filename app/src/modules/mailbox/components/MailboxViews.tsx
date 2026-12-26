import { ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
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

const NOTE_TEXT: Record<MailboxNote, string> = {
  connected: 'Your Gmail is connected.',
  cancelled: 'You cancelled at Google, so nothing was connected.',
  missing_send:
    'Google says the box for sending email was not ticked, so nothing was connected. Connect again and tick both boxes.',
  missing_read:
    'Google says the box for reading email was not ticked, so nothing was connected. Without it Rolish cannot show replies or stop follow-ups when someone answers. Connect again and tick both boxes.',
  missing_both:
    'Google says neither box was ticked, so nothing was connected. Connect again and tick both boxes: sending email, and reading email.',
  expired:
    'That visit to Google could not be used. It may have taken more than ten minutes, or been opened in another browser. Nothing was connected. Connect again from here.',
  other_address:
    'You chose a different Google account from the one that is connected. Nothing was changed. To switch, disconnect the current one first.',
  in_use:
    'That Gmail address is already connected to another Rolish account. Disconnect it there first, or choose another Google account.',
  setup:
    'Gmail cannot be connected right now because of a problem in how Rolish is set up with Google. It is not something you did. Nothing was connected.',
  error: 'Google did not complete the connection. Nothing was connected. Try again in a minute.',
  disconnected:
    'Your Gmail is disconnected. The reply text Rolish read from it is deleted, and Google has ended the access.',
  not_told:
    'Your Gmail is disconnected here, and the reply text Rolish read from it is deleted. But Google could not be reached to end the access on its side. Open myaccount.google.com/connections and remove Rolish there.',
};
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
