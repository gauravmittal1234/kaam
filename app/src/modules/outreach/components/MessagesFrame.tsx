import type { ReactNode } from 'react';
import { CompanyMark, Inbox, InboxList, InboxRow, Popover } from '@/components/ui';
import type { CompanyLogos } from '@/modules/companies';
import type { ConversationSummary } from '../types';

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

/** The candidate's Messages: threads with hiring teams on Rolish, then those by email. */
export function MessagesFrame({
  conversations,
  threads,
  current,
  logos,
  aside,
  children,
}: {
  conversations: ConversationItem[];
  threads: HiringThreadItem[];
  /** The address of the conversation that is open. None on the list's own page. */
  current: string | null;
  logos?: CompanyLogos;
  /** What the open conversation is about: an `InboxAbout`. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  const names = [...threads, ...conversations].map((item) => item.companyName);
  /** Two conversations with one company: the role tells them apart. */
  const isTwice = (name: string) => names.filter((other) => other === name).length > 1;
  return (
    <Inbox
      href="/messages"
      note={
        <Popover title="Your messages" label="How messages work" isIconOnly>
          <p>Rolish reads replies only to emails you sent from here.</p>
          <p>Nothing goes out by email until you approve it and press Send.</p>
        </Popover>
      }
      aside={aside}
      isOpen={current !== null}
      list={
        <>
          {threads.length > 0 ? (
            <InboxList title="On Rolish" data-testid="hiring-threads">
              {threads.map((thread) => (
                <InboxRow
                  key={thread.applicationId}
                  testId="hiring-thread-row"
                  mark={
                    <CompanyMark
                      name={thread.companyName}
                      logo={logos?.get(thread.companyId)}
                      size="lg"
                    />
                  }
                  href={`/messages/hiring/${thread.applicationId}`}
                  name={thread.companyName}
                  about={thread.roleTitle}
                  isAboutShown={isTwice(thread.companyName)}
                  at={thread.lastMessageAt}
                  last={thread.lastMessage?.text ?? 'No messages yet'}
                  isLastMine={thread.lastMessage?.side === 'candidate'}
                  needsAnswer={thread.needsAnswer}
                  unread={thread.unreadMessages}
                  isCurrent={current === `/messages/hiring/${thread.applicationId}`}
                />
              ))}
            </InboxList>
          ) : null}
          {conversations.length > 0 ? (
            <InboxList title="By email" hideTitle={threads.length === 0}>
              {conversations.map((item) => (
                <InboxRow
                  key={item.pitchId}
                  testId="conversation-row"
                  mark={
                    <CompanyMark
                      name={item.companyName}
                      logo={logos?.get(item.companyId)}
                      size="lg"
                    />
                  }
                  href={`/messages/${item.pitchId}`}
                  name={item.companyName}
                  about={item.roleTitle}
                  isAboutShown={isTwice(item.companyName)}
                  at={item.lastAt}
                  last={item.lastReplyPreview ?? 'No reply yet'}
                  unread={item.unreadCount}
                  needsAnswer={item.needsAnswer}
                  isCurrent={current === `/messages/${item.pitchId}`}
                />
              ))}
            </InboxList>
          ) : null}
        </>
      }
    >
      {children}
    </Inbox>
  );
}
