import type { ReactNode } from 'react';
import { CompanyMark, Inbox, InboxList, InboxRow, Popover } from '@/components/ui';
import type { CompanyLogos } from '@/modules/companies';
import { HEARD_TEXT, type ConversationSummary } from '../types';

export type ConversationItem = ConversationSummary;
/** A thread with a hiring team on Rolish. Those are read from the hiring module by the page. */
export interface HiringThreadItem {
  applicationId: number;
  roleTitle: string;
  companyId: number;
  companyName: string;
  unreadMessages: number;
  needsAnswer: boolean;
  /** The last message or the last step of the hiring team, whichever came later. */
  latest: { text: string; at: Date; isMine: boolean };
}

/** A hiring team that found them and asks to talk. Read from the people module by the page. */
export interface InvitationItem {
  invitationId: number;
  companyId: number;
  companyName: string;
  roleTitle: string;
  unread: number;
  needsAnswer: boolean;
  last: { text: string; at: Date; isMine: boolean };
}

/** The candidate's Messages: threads with hiring teams on Rolish, then those by email. */
export function MessagesFrame({
  conversations,
  threads,
  invitations = [],
  current,
  logos,
  children,
}: {
  conversations: ConversationItem[];
  threads: HiringThreadItem[];
  invitations?: InvitationItem[];
  /** The address of the conversation that is open. None on the list's own page. */
  current: string | null;
  logos?: CompanyLogos;
  children: ReactNode;
}) {
  const names = [...threads, ...invitations, ...conversations].map((item) => item.companyName);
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
      isOpen={current !== null}
      list={
        <>
          {invitations.length > 0 ? (
            <InboxList title="Invitations" data-testid="own-invitations">
              {invitations.map((item) => (
                <InboxRow
                  key={item.invitationId}
                  testId="own-invitation-row"
                  mark={
                    <CompanyMark
                      name={item.companyName}
                      logo={logos?.get(item.companyId)}
                      size="lg"
                    />
                  }
                  href={`/messages/invitations/${item.invitationId}`}
                  name={item.companyName}
                  about={item.roleTitle}
                  isAboutShown={isTwice(item.companyName)}
                  at={item.last.at}
                  last={item.last.text}
                  isLastMine={item.last.isMine}
                  needsAnswer={item.needsAnswer}
                  unread={item.unread}
                  isCurrent={current === `/messages/invitations/${item.invitationId}`}
                />
              ))}
            </InboxList>
          ) : null}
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
                  at={thread.latest.at}
                  last={thread.latest.text}
                  isLastMine={thread.latest.isMine}
                  needsAnswer={thread.needsAnswer}
                  unread={thread.unreadMessages}
                  isCurrent={current === `/messages/hiring/${thread.applicationId}`}
                />
              ))}
            </InboxList>
          ) : null}
          {conversations.length > 0 ? (
            <InboxList title="By email" hideTitle={threads.length + invitations.length === 0}>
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
                  last={
                    item.ownLastPreview ??
                    item.lastReplyPreview ??
                    (item.heard ? HEARD_TEXT[item.heard] : 'No reply yet')
                  }
                  isLastMine={item.ownLastPreview !== null}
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
