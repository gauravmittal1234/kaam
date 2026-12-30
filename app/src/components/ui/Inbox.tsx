import Link from 'next/link';
import type { HTMLAttributes, ReactNode } from 'react';
import { shownName } from '@/lib/shown-name';
import { ButtonLink } from './Button';
import { Icon } from './Icon';
import styles from './Inbox.module.css';
import { PageHeader } from './Page';
import { RecordList, RecordRow } from './RecordRow';
import { SplitList, SplitPane, SplitView } from './SplitView';
import { shortWhen } from './when';

/**
 * Messages, for candidates and for hiring teams: a `SplitView` of conversations. The list at the
 * left and one conversation beside it, over the whole width that is left.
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
  /** Beside the title: an info `Popover`, or a few words. */
  note?: ReactNode;
  /** A conversation is open. Its name is then the title of the page. */
  isOpen: boolean;
  /** One or more `InboxList`. */
  list: ReactNode;
  /** The open conversation, or what stands in its place. */
  children: ReactNode;
}) {
  return (
    <SplitView
      isOpen={isOpen}
      list={
        <SplitList
          head={
            <div className={styles.title}>
              {isOpen ? (
                <p>
                  <Link href={href}>Messages</Link>
                </p>
              ) : (
                <PageHeader
                  title="Messages"
                  actions={note ? <span data-tucked>{note}</span> : undefined}
                />
              )}
              {isOpen ? note : null}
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
      title={shownName(name)}
      hiddenTitle={shownName(about)}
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
          {isAboutShown ? `${shownName(about)}: ` : ''}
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
  open,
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
  /** The page of what it is about. A phone shows only its icon, so the title keeps the room. */
  open?: { href: string; label: string };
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
            <h1>{shownName(title)}</h1>
            <p>{about}</p>
          </div>
          {badge ? <span className={styles.badge}>{badge}</span> : null}
          {open ? (
            <span className={styles.open}>
              <ButtonLink href={open.href} size="sm" title={open.label}>
                <Icon name="briefcase" size="sm" />
                <span className={styles.openWords}>{open.label}</span>
                <span className="visually-hidden">: {shownName(title)}</span>
              </ButtonLink>
            </span>
          ) : null}
        </>
      }
      foot={reply}
    >
      {/* Few words stand by the place to answer them, not at the top of an empty page. */}
      <div className={styles.flow}>{children}</div>
    </SplitPane>
  );
}

/** The answer, at the foot of the conversation: a `Composer`, or why there is none. */
export function InboxReply(props: HTMLAttributes<HTMLElement>) {
  return <section aria-label="Reply" {...props} className={styles.reply} />;
}
