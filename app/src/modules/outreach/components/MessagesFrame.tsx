import type { ReactNode } from 'react';
import Link from 'next/link';
import { Card, CompanyMark } from '@/components/ui';
import type { CompanyLogos } from '@/modules/companies';
import { formatDay } from '../format';
import type { ConversationSummary } from '../types';
import styles from './outreach.module.css';
import own from './messages.module.css';

export type ConversationItem = ConversationSummary;
/** A thread with a hiring team on Rolish. Those are read from the hiring module by the page. */
export interface HiringThreadItem {
  applicationId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  unreadMessages: number;
  needsAnswer: boolean;
  /** The start of the last message, and whether the candidate wrote it. */
  lastMessage: { side: 'hiring' | 'candidate'; text: string } | null;
  lastMessageAt: Date | null;
}

function Row({
  href,
  roleTitle,
  companyName,
  at,
  preview,
  unread,
  isWaiting = false,
  isCurrent,
  testId,
  logo,
}: {
  href: string;
  roleTitle: string;
  companyName: string;
  at: Date | null;
  preview: string;
  unread: number;
  /** The other side wrote last and waits for an answer. */
  isWaiting?: boolean;
  isCurrent: boolean;
  testId: string;
  logo: string | undefined;
}) {
  return (
    <li data-testid={testId} data-current={isCurrent ? '' : undefined}>
      <CompanyMark name={companyName} logo={logo} />
      <div className={own.rowMain}>
        <div className={own.rowTop}>
          <span>{companyName}</span>
          {at ? <time dateTime={at.toISOString()}>{formatDay(at)}</time> : null}
        </div>
        <Link href={href} aria-current={isCurrent ? 'page' : undefined}>
          {roleTitle}
        </Link>
        <div className={own.rowEnd}>
          {/* Text from outside: shown as text only. */}
          <p data-unread={unread > 0 ? '' : undefined}>{preview}</p>
          {unread > 0 ? (
            <span className={styles.unread}>
              {unread}
              <span className="visually-hidden"> new</span>
            </span>
          ) : isWaiting ? (
            <span className={own.toAnswer}>To answer</span>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * Messages: the list at the left and one conversation beside it. On a phone only one of
 * them shows: the list on its own page, the conversation on its own address.
 */
export function MessagesFrame({
  conversations,
  threads,
  current,
  logos,
  children,
}: {
  conversations: ConversationItem[];
  threads: HiringThreadItem[];
  /** The address of the conversation that is open. None on the list's own page. */
  current: string | null;
  logos?: CompanyLogos;
  children: ReactNode;
}) {
  return (
    <div className={own.frame} data-open={current ? '' : undefined}>
      <Card className={own.list}>
        {current ? (
          <p className={own.listTitle}>
            <Link href="/messages">Messages</Link>
          </p>
        ) : null}
        {threads.length > 0 ? (
          <section data-testid="hiring-threads" aria-labelledby="threads-title">
            <h2 id="threads-title" className={own.group}>
              From hiring teams on Rolish
            </h2>
            <ul>
              {threads.map((thread) => (
                <Row
                  key={thread.applicationId}
                  testId="hiring-thread-row"
                  logo={logos?.get(thread.companyId)}
                  href={`/messages/hiring/${thread.applicationId}`}
                  roleTitle={thread.roleTitle}
                  companyName={thread.companyName}
                  at={thread.lastMessageAt}
                  preview={
                    thread.lastMessage
                      ? `${thread.lastMessage.side === 'candidate' ? 'You: ' : ''}${thread.lastMessage.text}`
                      : 'No messages yet'
                  }
                  isWaiting={thread.needsAnswer}
                  unread={thread.unreadMessages}
                  isCurrent={current === `/messages/hiring/${thread.applicationId}`}
                />
              ))}
            </ul>
          </section>
        ) : null}
        {conversations.length > 0 ? (
          <section aria-labelledby="conversations-title">
            <h2
              id="conversations-title"
              className={threads.length > 0 ? own.group : 'visually-hidden'}
            >
              By email
            </h2>
            <ul>
              {conversations.map((item) => (
                <Row
                  key={item.pitchId}
                  testId="conversation-row"
                  logo={logos?.get(item.companyId)}
                  href={`/messages/${item.pitchId}`}
                  roleTitle={item.roleTitle}
                  companyName={item.companyName}
                  at={item.lastAt}
                  preview={item.lastReplyPreview ?? 'You wrote to them. No reply yet.'}
                  unread={item.unreadCount}
                  isCurrent={current === `/messages/${item.pitchId}`}
                />
              ))}
            </ul>
          </section>
        ) : null}
      </Card>
      <div className={own.pane}>{children}</div>
    </div>
  );
}

/** The hiring team's thread brings its own way back, which only a phone needs. */
export function HiringThreadPane({ children }: { children: ReactNode }) {
  return <div className={own.thread}>{children}</div>;
}
