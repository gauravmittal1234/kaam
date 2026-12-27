import { ButtonLink } from '@/components/ui';
import type { ThreadMessage } from '../applications';
import { formatDayTime } from '../format';
import styles from './hiring.module.css';

/** Pieces both sides of an application use: the thread, and the way through a long list. */

/** With more messages than this, the newest is out of sight when the page opens. */
const LONG_THREAD = 8;

export function Thread({
  messages,
  mine,
  path,
  query,
  hasOlder,
  isOlder,
}: {
  messages: ThreadMessage[];
  mine: 'hiring' | 'candidate';
  /** The page this thread is on, and what its address needs besides the place in the list. */
  path: string;
  query?: string;
  hasOlder: boolean;
  isOlder: boolean;
}) {
  return (
    <>
      <Pages
        what="messages"
        path={path}
        query={query}
        param="messagesBefore"
        first={messages[0]?.id}
        hasOlder={hasOlder}
        isOlder={isOlder}
      />
      {messages.length > LONG_THREAD && !isOlder ? (
        <p className={styles.toNewest}>
          <a href="#newest-message">Go to the newest message</a>
        </p>
      ) : null}
      <ol className={styles.thread} data-testid="application-thread">
        {messages.map((message, index) => (
          <li
            key={message.id}
            id={index === messages.length - 1 ? 'newest-message' : undefined}
            className={message.side === mine ? `${styles.bubble} ${styles.mine}` : styles.bubble}
          >
            <span className={styles.bubbleMeta}>
              {message.side === mine ? 'You' : message.senderName}
              {message.side === mine && mine === 'hiring' ? ` (${message.senderName})` : ''} ·{' '}
              {formatDayTime(message.sentAt)}
            </span>
            <div className={styles.letter}>
              {/* Text a person typed: rendered as text, never as markup. */}
              <div className={styles.letterBody} data-testid="thread-message">
                {message.body}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}

/** Above a list that is cut: the way to what came before, and back to the newest. */
export function Pages({
  what,
  path,
  query,
  param,
  first,
  hasOlder,
  isOlder,
}: {
  what: 'messages' | 'notes';
  path: string;
  query?: string;
  param: 'messagesBefore' | 'notesBefore';
  /** The oldest one on this page. */
  first?: number;
  hasOlder: boolean;
  /** This page is not the newest one. */
  isOlder: boolean;
}) {
  if (!hasOlder && !isOlder) return null;
  return (
    <nav className={styles.pages} aria-label={`Older and newer ${what}`}>
      {hasOlder && first ? (
        <ButtonLink href={`${path}?${query ? `${query}&` : ''}${param}=${first}`} size="sm">
          Show older {what}
        </ButtonLink>
      ) : null}
      {isOlder ? (
        <ButtonLink href={query ? `${path}?${query}` : path} size="sm" variant="ghost">
          Back to the newest
        </ButtonLink>
      ) : null}
    </nav>
  );
}

/** Said where a list is cut: the newest are shown, and there may be older ones. */
export function OnlyNewest({ count, limit, what }: { count: number; limit: number; what: string }) {
  if (count < limit) return null;
  return (
    <p className={styles.small}>
      Only the newest {limit.toLocaleString('en-IN')} {what} are shown.
    </p>
  );
}
