import Link from 'next/link';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './Inbox.module.css';
import { RecordList, RecordRow } from './RecordRow';
import { SplitList, SplitPane, SplitView } from './SplitView';
import { shortWhen } from './when';

/**
 * Messages, for candidates and for hiring teams: a `SplitView` of conversations. The list at the
 * left, one conversation beside it and, on a wide screen, what it is about.
 */
export function Inbox({
  href,
  note,
  isOpen,
  list,
  aside,
  children,
}: {
  /** The address of the list by itself. */
  href: string;
  /** Beside the title: an info `Popover`, or a few words. */
  note?: ReactNode;
  /** A conversation is open. Its name is then the title of the page. */
  isOpen: boolean;
  /** One or more `InboxList`. */
  list: ReactNode;
  /** An `InboxAbout`. */
  aside?: ReactNode;
  /** The open conversation, or what stands in its place. */
  children: ReactNode;
}) {
  return (
    <SplitView
      isOpen={isOpen}
      aside={aside}
      list={
        <SplitList
          head={
            <div className={styles.title}>
              {isOpen ? (
                <p>
                  <Link href={href}>Messages</Link>
                </p>
              ) : (
                <h1>Messages</h1>
              )}
              {note}
            </div>
          }
        >
          {list}
        </SplitList>
      }
    >
      {children}
    </SplitView>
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
    <RecordList {...rest} title={hideTitle ? undefined : title} label={title}>
      {children}
    </RecordList>
  );
}

export interface InboxRowProps {
  href: string;
  /** The picture of the person or company. */
  mark: ReactNode;
  /** Who the conversation is with. */
  name: string;
  /** The role it is about. Read out; shown when `isAboutShown`. */
  about: string;
  /** Another conversation in the list has the same name, so the role tells them apart. */
  isAboutShown?: boolean;
  at: Date | null;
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
  isAboutShown,
  at,
  last,
  isLastMine,
  unread,
  needsAnswer,
  isCurrent,
  testId,
}: InboxRowProps) {
  return (
    <RecordRow
      data-testid={testId}
      href={href}
      picture={mark}
      title={name}
      hiddenTitle={about}
      value={
        needsAnswer && unread === 0 ? (
          'To answer'
        ) : at ? (
          <time dateTime={at.toISOString()}>{shortWhen(at)}</time>
        ) : null
      }
      valueTone={needsAnswer && unread === 0 ? 'needs' : 'quiet'}
      detail={
        <>
          {isAboutShown ? `${about}: ` : ''}
          {isLastMine ? 'You: ' : ''}
          {last}
        </>
      }
      count={unread}
      isCurrent={isCurrent}
      isInPlace
    />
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
  reply,
  startAtEnd,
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
  /** An `InboxReply`. */
  reply?: ReactNode;
  startAtEnd?: boolean;
  children: ReactNode;
  'data-testid'?: string;
}) {
  return (
    <SplitPane
      {...rest}
      label="Conversation so far"
      back={{ href: backHref, label: 'Messages' }}
      startAtEnd={startAtEnd}
      head={
        <>
          {mark}
          <div className={styles.who}>
            <h1>{title}</h1>
            <p>{about}</p>
          </div>
          {badge ? <span className={styles.badge}>{badge}</span> : null}
          {action}
        </>
      }
      foot={reply}
    >
      {children}
    </SplitPane>
  );
}

/** The answer, at the foot of the conversation: a `Composer`, or why there is none. */
export function InboxReply(props: HTMLAttributes<HTMLElement>) {
  return <section aria-label="Reply" {...props} className={styles.reply} />;
}

/** What the open conversation is about, beside it on a wide screen. */
export function InboxAbout({
  mark,
  title,
  about,
  facts,
  children,
}: {
  mark: ReactNode;
  title: string;
  about: string;
  facts?: { label: string; value: ReactNode }[];
  /** At most two quiet buttons. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.about}>
      {mark}
      <h2>{title}</h2>
      <p>{about}</p>
      {facts?.length ? (
        <dl>
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children ? <div className={styles.aboutActions}>{children}</div> : null}
    </div>
  );
}
