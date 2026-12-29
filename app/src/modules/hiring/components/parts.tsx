import { ButtonLink, Icon } from '@/components/ui';
import type { ThreadMessage } from '../applications';
import { formatDayTime } from '../format';
import styles from './hiring.module.css';

/** Pieces both sides of an application use: the thread, and the way through a long list. */

/** With more messages than this, the newest is out of sight when the page opens. */
const LONG_THREAD = 8;

/** Something that happened between the messages, in our own words. */
export interface ThreadEvent {
  id: string;
  text: string;
  at: Date;
  /** What a person added to it, in their own words. */
  note?: string | null;
  /** It is a card with a way to it, not only a line. */
  open?: { href: string; label: string; icon: 'calendar' | 'star' };
}

export function Thread({
  messages,
  events = [],
  mine,
  path,
  query,
  hasOlder,
  isOlder,
}: {
  messages: ThreadMessage[];
  events?: ThreadEvent[];
  mine: 'hiring' | 'candidate';
  /** The page this thread is on, and what its address needs besides the place in the list. */
  path: string;
  query?: string;
  hasOlder: boolean;
  isOlder: boolean;
}) {
  // A page of older messages shows only what was written; a cut list, only what came after the cut.
  const from = hasOlder ? (messages[0]?.sentAt.getTime() ?? 0) : 0;
  const told = isOlder ? [] : events.filter((event) => event.at.getTime() >= from);
  const entries = [
    ...told.map((event) => ({ at: event.at, event, message: null })),
    ...messages.map((message) => ({ at: message.sentAt, event: null, message })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const newest = messages.at(-1)?.id;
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
        {entries.map(({ event, message }) =>
          event ? (
            <EventLine key={event.id} event={event} />
          ) : (
            <li
              key={message.id}
              id={message.id === newest ? 'newest-message' : undefined}
              className={message.side === mine ? `${styles.bubble} ${styles.mine}` : styles.bubble}
            >
              <span className={styles.bubbleMeta}>
                {message.side === mine ? 'You' : message.senderName}
                {message.side === mine && mine === 'hiring'
                  ? ` (${message.senderName})`
                  : ''} · {formatDayTime(message.sentAt)}
              </span>
              <div className={styles.letter}>
                {/* Text a person typed: rendered as text, never as markup. */}
                <div className={styles.letterBody} data-testid="thread-message">
                  {message.body}
                </div>
              </div>
            </li>
          ),
        )}
      </ol>
    </>
  );
}

function EventLine({ event }: { event: ThreadEvent }) {
  const when = <time dateTime={event.at.toISOString()}>{formatDayTime(event.at)}</time>;
  if (!event.open) {
    return (
      <li className={styles.event} data-testid="thread-event">
        {event.text} {when}
        {event.note ? <q>{event.note}</q> : null}
      </li>
    );
  }
  return (
    <li className={styles.eventCard} data-testid="thread-event">
      <Icon name={event.open.icon} />
      <div>
        <strong>{event.text}</strong>
        {when}
      </div>
      <ButtonLink href={event.open.href} size="sm">
        {event.open.label}
      </ButtonLink>
    </li>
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
