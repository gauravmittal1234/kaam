import Link from 'next/link';
import type { HTMLAttributes, ReactNode } from 'react';
import { Card } from './Card';
import styles from './Inbox.module.css';
import { BackLink } from './Page';

/**
 * Messages, for candidates and for hiring teams: the list at the left and one conversation
 * beside it, both down to the foot of the window. On a phone only one of them shows.
 */
export function Inbox({
  href,
  note,
  isOpen,
  list,
  children,
}: {
  /** The address of the list by itself. */
  href: string;
  /** One line under the title. */
  note?: string;
  /** A conversation is open. Its name is then the title of the page. */
  isOpen: boolean;
  /** One or more `InboxList`. */
  list: ReactNode;
  /** The open conversation, or what stands in its place. */
  children: ReactNode;
}) {
  return (
    <div className={styles.inbox} data-open={isOpen || undefined}>
      <Card className={styles.side}>
        <header className={styles.title}>
          {isOpen ? (
            <p>
              <Link href={href}>Messages</Link>
            </p>
          ) : (
            <h1>Messages</h1>
          )}
          {note ? <span>{note}</span> : null}
        </header>
        {list}
      </Card>
      <div className={styles.pane}>{children}</div>
    </div>
  );
}

/** Conversations of one kind. The title is only for a list with more than one kind. */
export function InboxList({
  title,
  hideTitle,
  children,
  ...rest
}: {
  title: string;
  hideTitle?: boolean;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLElement>, 'title'>) {
  return (
    <section {...rest} className={styles.group} aria-label={title}>
      <h2 className={hideTitle ? 'visually-hidden' : undefined}>{title}</h2>
      <ul>{children}</ul>
    </section>
  );
}

export interface InboxRowProps {
  href: string;
  /** The picture of the person or company. */
  mark: ReactNode;
  /** Who the conversation is with. */
  name: string;
  /** The role it is about. */
  about: string;
  at: Date | null;
  /** `at` in words. */
  day: string;
  /** The start of the last message. From outside: shown as text only. */
  last: string;
  /** The reader's own side wrote the last message. */
  isLastMine?: boolean;
  unread: number;
  /** The other side wrote last and waits for an answer. */
  needsAnswer?: boolean;
  isCurrent: boolean;
  testId: string;
}

export function InboxRow({
  href,
  mark,
  name,
  about,
  at,
  day,
  last,
  isLastMine,
  unread,
  needsAnswer,
  isCurrent,
  testId,
}: InboxRowProps) {
  return (
    <li
      className={styles.row}
      data-testid={testId}
      data-current={isCurrent || undefined}
      data-unread={unread > 0 || undefined}
    >
      {mark}
      <div>
        <Link href={href} aria-current={isCurrent ? 'page' : undefined}>
          <b>{name}</b> <span>{about}</span>
        </Link>
        {at ? <time dateTime={at.toISOString()}>{day}</time> : null}
        <div className={styles.last}>
          <p>
            {isLastMine ? 'You: ' : ''}
            {last}
          </p>
          {unread > 0 ? (
            <span className={styles.unread}>
              {unread}
              <span className="visually-hidden"> unread</span>
            </span>
          ) : needsAnswer ? (
            <span className={styles.toAnswer}>To answer</span>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** One conversation: who it is with, what was written, and the place to answer at its foot. */
export function InboxThread({
  backHref,
  mark,
  title,
  about,
  badge,
  action,
  children,
  ...rest
}: {
  /** The list, which a phone has to go back to. */
  backHref: string;
  mark: ReactNode;
  title: string;
  about: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'title'>) {
  return (
    <>
      <div className={styles.back}>
        <BackLink href={backHref} label="Messages" />
      </div>
      <Card {...rest} className={styles.thread}>
        <header className={styles.head}>
          {mark}
          <div>
            <h1>{title}</h1>
            <p>{about}</p>
          </div>
          {badge ? <span className={styles.badge}>{badge}</span> : null}
          {action}
        </header>
        {children}
      </Card>
    </>
  );
}

/** The answer, at the foot of the conversation. `isSticky` keeps it in view in a long one. */
export function InboxReply({
  isSticky,
  ...rest
}: { isSticky?: boolean } & HTMLAttributes<HTMLElement>) {
  return (
    <section
      aria-label="Reply"
      {...rest}
      className={styles.reply}
      data-sticky={isSticky || undefined}
    />
  );
}
