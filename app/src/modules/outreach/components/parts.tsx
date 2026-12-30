import { Icon } from '@/components/ui';
import { ConnectPanel } from '@/modules/mailbox/components';
import type { MailStatus, MessageView } from '../types';
import { SettleButtons } from './OutreachControls';
import styles from './outreach.module.css';

export const RECIPIENT_LABEL = {
  hiring_manager: 'Hiring manager',
  recruiter: 'Recruiter',
  founder: 'Founder',
  careers_inbox: 'Careers inbox',
} as const;

export const who = (message: MessageView) =>
  message.toName ? `${message.toName} (${message.toEmail})` : message.toEmail;

/** Why nothing can be sent, and the way to fix it. `returnTo` is the page this is on. */
export function MailNotice({ mail, returnTo }: { mail: MailStatus; returnTo: string }) {
  if (mail.state === 'ready') return null;
  if (mail.state === 'off') {
    return (
      <p className={styles.notice} data-testid="mail-state">
        <Icon name="info" size="sm" />
        <span>
          Emails go from your own Gmail or email app for now. What you write here is kept.
        </span>
      </p>
    );
  }
  return (
    <div data-testid="mail-state">
      <ConnectPanel returnTo={returnTo} address={mail.address} />
    </div>
  );
}

/** A send Gmail never confirmed: the candidate looks, and says. */
export function SettleCard({ message }: { message: MessageView }) {
  return (
    <div className={styles.settle} role="group" aria-label="Settle this send" data-testid="settle">
      <h3>Did this email go?</h3>
      <p className={styles.small}>
        Rolish sent this to {who(message)}, but your mailbox never confirmed it. Open your Sent
        folder and look for the subject “{message.subject}”.
      </p>
      <SettleButtons messageId={message.id} />
      <p className={styles.small}>
        If you say it is not there, Rolish looks in your mailbox once more first. Nothing goes out
        again until you press Send yourself.
      </p>
    </div>
  );
}

export const SETTLED_TEXT =
  'You told Rolish this one is in your Sent folder. Rolish has not found it there yet and cannot see replies to it, so watch your own inbox. Follow-ups wait until it is found.';

export function Letter({ message, testId }: { message: MessageView; testId?: string }) {
  return (
    <div className={styles.letter}>
      <div className={styles.letterHead}>
        <strong>{message.subject}</strong>
        <span>
          To {who(message)}
          {message.ccEmail ? ` · CC ${message.ccEmail}` : ''}
        </span>
      </div>
      <div className={styles.letterBody} data-testid={testId}>
        {message.body}
      </div>
    </div>
  );
}

/** Shown while a draft still says exactly what a connected assistant saved. */
export function AssistantNote({ appName }: { appName: string }) {
  return (
    <p className={`${styles.notice} ${styles.info}`} data-testid="assistant-note">
      <Icon name="info" size="sm" />
      <span>
        Drafted by your assistant ({appName}). Rolish has not checked what it says against your
        profile, so read every line before you approve it.
      </span>
    </p>
  );
}
