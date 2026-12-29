import type { ReactNode } from 'react';
import { Avatar, ButtonLink, Icon } from '@/components/ui';
import { formatDay, formatDayTime, plural } from '../format';
import { CONNECTION_ENDED, type MailStatus, type MessageView, type TrackerPitch } from '../types';
import { AutoRefresh } from './OutreachControls';
import { MailNotice, RECIPIENT_LABEL, SettleCard, SETTLED_TEXT, who } from './parts';
import styles from './outreach.module.css';

export { TrackerDetail } from './ApplicationView';
export { ConversationView } from './ConversationView';

export interface SendStatusProps {
  pitchId: number;
  mail: MailStatus;
  first: MessageView | null;
  sentAt: Date | null;
  /** What has happened since it went, and what comes next. */
  since?: Since | null;
  /** Where the next pitch starts, offered once this one has gone. */
  nextHref?: string | null;
  now?: Date;
}

export type Since = Pick<TrackerPitch, 'followUps' | 'page' | 'replyCount' | 'needsAnswer'>;

/**
 * It has gone, whichever way it went: the one moment worth a picture, with the same two ways on
 * after an email and after applying on Rolish.
 */
export function GonePanel({
  testId,
  title,
  level = 2,
  href,
  label,
  nextHref,
  story,
  children,
}: {
  testId: string;
  title: string;
  level?: 1 | 2;
  /** Their application. */
  href: string;
  label: string;
  nextHref?: string | null;
  story?: ReactNode;
  children: ReactNode;
}) {
  const Title = `h${level}` as const;
  return (
    <div className={styles.gone} role="status" data-testid={testId}>
      <div>
        <Title className={styles.goneTitle}>{title}</Title>
        <p>{children}</p>
        <div className={styles.goneActs}>
          <ButtonLink href={href} variant="primary">
            {label}
          </ButtonLink>
          {nextHref ? (
            <ButtonLink href={nextHref} variant="outline">
              Pitch the next one
            </ButtonLink>
          ) : null}
        </div>
      </div>
      <svg className={styles.flight} viewBox="0 0 280 72" aria-hidden="true">
        <path className={styles.trail} pathLength="1" d="M4 62C70 70 96 22 150 34s70 10 96-12" />
        <path className={styles.plane} d="M276 6 238 20l14 6 6 14z" />
      </svg>
      {story}
    </div>
  );
}

/** What became of sending it: on its way, gone, or why it did not go. Nothing before that. */
export function SendStatus({
  pitchId,
  mail,
  first,
  sentAt,
  since = null,
  nextHref = null,
  now,
}: SendStatusProps) {
  // The email can go between two reads of the same screen: the message then says "sent"
  // a moment before the pitch does. Believe the message, and read the screen again.
  const wentAt = sentAt ?? (first?.status === 'sent' ? first.sentAt : null);
  if (wentAt) {
    return (
      <>
        {sentAt ? null : <AutoRefresh />}
        <GonePanel
          testId="sent"
          title={isFresh(wentAt, now) ? 'Your pitch is on its way' : 'You sent this pitch'}
          href={`/tracker/${pitchId}`}
          label={since?.needsAnswer ? 'Read the reply' : 'See your application'}
          // Straight after one, the next. Later the application is what they came for.
          nextHref={isFresh(wentAt, now) && !since?.needsAnswer ? nextHref : null}
          story={since ? <Story since={since} first={first} wentAt={wentAt} /> : null}
        >
          Sent on {formatDayTime(wentAt)}
          {first ? ` to ${who(first)}` : ''}. This pitch can no longer be changed.
        </GonePanel>
        {first?.isSettled ? (
          <p className={styles.notice} data-testid="settled">
            <Icon name="info" size="sm" />
            <span>{SETTLED_TEXT}</span>
          </p>
        ) : null}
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
        <SettleCard message={first} />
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
  if (first?.status !== 'failed' || !first.failure) return null;
  // The reason the last try failed no longer holds.
  if (first.failure === CONNECTION_ENDED && mail.state === 'ready') {
    return (
      <p className={`${styles.notice} ${styles.info}`} role="status" data-testid="connected-again">
        <Icon name="info" size="sm" />
        <span>Your Gmail is connected again. Nothing was sent before, so send it again.</span>
      </p>
    );
  }
  return (
    <p className={`${styles.notice} ${styles.bad}`} role="alert" data-testid="send-failure">
      <Icon name="alert" size="sm" />
      <span>{first.failure}</span>
    </p>
  );
}

const isFresh = (wentAt: Date, now: Date = new Date()) =>
  now.getTime() - wentAt.getTime() < 24 * 60 * 60 * 1000;

/** Where one follow-up stands, in a few words and one of three looks. */
function stepOf(message: MessageView): { text: string; look: 'done' | 'yours' | 'next' | 'off' } {
  switch (message.status) {
    case 'sent':
      return { text: message.sentAt ? `Sent ${formatDay(message.sentAt)}` : 'Sent', look: 'done' };
    case 'needs_approval':
      return { text: 'Draft ready for you to approve', look: 'yours' };
    case 'approved':
      return { text: 'Approved, waits for you to press Send', look: 'yours' };
    case 'failed':
      return { text: 'Did not go, needs you', look: 'yours' };
    case 'skipped':
      return { text: 'Skipped', look: 'off' };
    case 'cancelled':
      return { text: 'Cancelled', look: 'off' };
    case 'planned':
      return {
        text: message.dueAt ? `Drafted for you ${formatDay(message.dueAt)}` : 'Planned',
        look: 'next',
      };
    default:
      return { text: 'Under way', look: 'next' };
  }
}

/** From the first email to the last follow-up, on one line: what has happened, what comes next. */
function Story({
  since,
  first,
  wentAt,
}: {
  since: Since;
  first: MessageView | null;
  wentAt: Date;
}) {
  const { page, replyCount, followUps, needsAnswer } = since;
  return (
    <ol className={styles.story} aria-label="Since you sent it" data-testid="sent-story">
      <li data-look="done">
        <i aria-hidden="true">
          <Icon name="send" size="sm" />
        </i>
        <b>Sent</b>
        <span>
          {formatDay(wentAt)}
          {first?.toName ? ` to ${first.toName}` : ''}
        </span>
      </li>
      {page ? (
        <li data-look={page.viewCount > 0 ? 'done' : 'next'}>
          <i aria-hidden="true">
            <Icon name="eye" size="sm" />
          </i>
          <b>Page opened</b>
          <span>
            {page.viewCount > 0
              ? `${plural(page.viewCount, 'view')}${page.lastViewedAt ? `, latest ${formatDay(page.lastViewedAt)}` : ''}`
              : 'Not yet'}
          </span>
        </li>
      ) : null}
      {replyCount > 0 ? (
        <li data-look={needsAnswer ? 'yours' : 'done'}>
          <i aria-hidden="true">
            <Icon name="chat" size="sm" />
          </i>
          <b>{plural(replyCount, 'reply', 'replies')}</b>
          <span>{needsAnswer ? 'Waits for your answer' : 'Answered'}</span>
        </li>
      ) : null}
      {followUps.map((message) => {
        const { text, look } = stepOf(message);
        const name = message.toName ?? message.toEmail;
        return (
          <li key={message.id} data-look={look}>
            <i aria-hidden="true">
              {look === 'done' ? <Icon name="check" size="sm" /> : <Avatar name={name} size="sm" />}
            </i>
            <b>{name}</b>
            <span>
              {message.recipientType ? `${RECIPIENT_LABEL[message.recipientType]}. ` : ''}
              {text}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
