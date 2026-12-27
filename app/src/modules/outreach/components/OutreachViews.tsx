import { ButtonLink, Icon } from '@/components/ui';
import { formatDayTime } from '../format';
import {
  CONNECTION_ENDED,
  OUTREACH_SENDS_PER_DAY,
  type MailStatus,
  type MessageView,
} from '../types';
import { ActionButton, AutoRefresh } from './OutreachControls';
import { MailNotice, SettleCard, SETTLED_TEXT, who } from './parts';
import styles from './outreach.module.css';

export { TrackerDetail } from './ApplicationView';
export { ConversationView } from './ConversationView';

export interface SendCardProps {
  pitchId: number;
  mail: MailStatus;
  /** True when mail goes to the development mailbox and not to a person. */
  isDevMailbox: boolean;
  first: MessageView | null;
  sentAt: Date | null;
  hasVoiceIntro: boolean;
  /** The screen says, above this card, that the pitch also goes to the hiring team on Rolish. */
  rolishNoticeShown?: boolean;
  /** Why nothing can be sent to this company for now. The button is not shown. */
  holdText?: string | null;
}

/** Shown under "Approved": what pressing Send does, and the button. */
export function SendCard({
  pitchId,
  mail,
  isDevMailbox,
  first,
  sentAt,
  hasVoiceIntro,
  rolishNoticeShown = false,
  holdText = null,
}: SendCardProps) {
  // The email can go between two reads of the same screen: the message then says "sent"
  // a moment before the pitch does. Believe the message, and read the screen again.
  const wentAt = sentAt ?? (first?.status === 'sent' ? first.sentAt : null);
  if (wentAt) {
    return (
      <>
        {sentAt ? null : <AutoRefresh />}
        <div className={styles.gone} role="status" data-testid="sent">
          <svg className={styles.flight} viewBox="0 0 280 72" aria-hidden="true">
            <path
              className={styles.trail}
              pathLength="1"
              d="M4 62C70 70 96 22 150 34s70 10 96-12"
            />
            <path className={styles.plane} d="M276 6 238 20l14 6 6 14z" />
          </svg>
          <p className={styles.goneTitle}>Your pitch is on its way</p>
          <p>
            Sent on {formatDayTime(wentAt)}
            {first ? ` to ${who(first)}` : ''}. This pitch can no longer be changed.
          </p>
        </div>
        {first?.isSettled ? (
          <p className={styles.notice} data-testid="settled">
            <Icon name="info" size="sm" />
            <span>{SETTLED_TEXT}</span>
          </p>
        ) : null}
        <div className={styles.row}>
          <ButtonLink href={`/tracker/${pitchId}`} variant="primary" size="sm">
            Open the application
          </ButtonLink>
        </div>
      </>
    );
  }
  if (first?.isInDoubt) {
    return (
      <>
        {/* Rolish looks in the mailbox before it takes either answer, so it must be connected. */}
        {mail.state === 'needs_reconnect' ? (
          <MailNotice mail={mail} returnTo={`/pitches/${pitchId}`} />
        ) : null}
        <div id="send" className={styles.anchor}>
          <SettleCard message={first} />
        </div>
      </>
    );
  }
  if (first?.status === 'queued') {
    return (
      <p className={`${styles.notice} ${styles.info}`} role="status" data-testid="sending">
        <Icon name="info" size="sm" />
        <span>{first.failure ?? 'Sending. This usually takes a few seconds.'}</span>
        <AutoRefresh />
      </p>
    );
  }
  if (holdText) {
    return (
      <p className={styles.notice} data-testid="pitch-on-hold">
        <Icon name="info" size="sm" />
        <span>{holdText}</span>
      </p>
    );
  }
  // The reason the last try failed no longer holds.
  const isBack =
    first?.status === 'failed' && first.failure === CONNECTION_ENDED && mail.state === 'ready';
  return (
    <>
      {first?.status === 'failed' && first.failure && !isBack ? (
        <p className={`${styles.notice} ${styles.bad}`} role="alert" data-testid="send-failure">
          <Icon name="alert" size="sm" />
          <span>{first.failure}</span>
        </p>
      ) : null}
      {isBack ? (
        <p
          className={`${styles.notice} ${styles.info}`}
          role="status"
          data-testid="connected-again"
        >
          <Icon name="info" size="sm" />
          <span>Your Gmail is connected again. Nothing was sent before, so press Send.</span>
        </p>
      ) : null}
      <h3 id="send" className={styles.anchor}>
        When you press Send
      </h3>
      <ul className={styles.points}>
        <li>
          {isDevMailbox
            ? 'This is a development build: the email goes to the development mailbox, not to a real person.'
            : mail.address
              ? `The email goes from ${mail.address} to the recipients you approved.`
              : 'The email goes from your own mailbox to the recipients you approved.'}
        </li>
        <li>The case study and the resume are attached as PDF files.</li>
      </ul>
      <details className={styles.more}>
        <summary>More about what is sent</summary>
        <ul className={styles.points}>
          <li>
            One line is added under your text: “The case study is also online:” and a link to a page
            that shows the case study{hasVoiceIntro ? ' and your voice intro' : ''}, and nothing
            else about you. You can turn that page off at any time.
          </li>
          <li>
            No tracking image is added. We count visits to the page link only, never who opened the
            email.
          </li>
          <li>
            Follow-ups are drafted for you when they are due. Each one waits for your approval.
          </li>
          <li>You can send up to {OUTREACH_SENDS_PER_DAY} messages in 24 hours.</li>
        </ul>
      </details>
      <MailNotice mail={mail} returnTo={`/pitches/${pitchId}`} />
      {mail.state === 'ready' ? (
        <div className={styles.row}>
          <ActionButton
            action={rolishNoticeShown ? 'sendPitchAndRolish' : 'sendPitch'}
            id={pitchId}
            variant="primary"
            size="md"
            testId="send-pitch"
          >
            Send now
          </ActionButton>
        </div>
      ) : null}
    </>
  );
}
