import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  Inbox,
  InboxList,
  InboxReply,
  InboxRow,
  InboxThread,
  PageHeader,
  Stack,
} from '@/components/ui';
import type { ApplicationDetail } from '../applications';
import { STAGE_TONE } from '../format';
import type { Conversation } from '../inbox';
import { STAGE_LABEL } from '../types';
import styles from './company.module.css';
import { HiringMessageForm, ThreadSeenMarker } from './HiringControls';
import { Thread } from './parts';

// --- conversations --------------------------------------------------------------------------

export function MessagesView({
  conversations,
  open,
}: {
  conversations: Conversation[];
  /** The conversation being read, if one was chosen. */
  open: ApplicationDetail | null;
}) {
  if (conversations.length === 0 && !open) {
    return (
      <Stack>
        <PageHeader title="Messages" />
        <Card>
          <EmptyState
            art="messages"
            title="No conversations yet"
            tall
            action={
              <ButtonLink href="/hiring/applicants" variant="primary">
                See applicants
              </ButtonLink>
            }
          >
            Open an applicant and write to them. They read it in Rolish, and their answers come back
            here.
          </EmptyState>
        </Card>
      </Stack>
    );
  }
  return (
    <Inbox
      href="/hiring/messages"
      isOpen={open !== null}
      list={
        conversations.length === 0 ? (
          <p className={styles.pad}>No conversations yet.</p>
        ) : (
          <InboxList title="Conversations" hideTitle data-testid="conversations">
            {conversations.map((item) => (
              <InboxRow
                key={item.applicationId}
                testId="conversation-row"
                href={`/hiring/messages?application=${item.applicationId}`}
                mark={<Avatar name={item.candidateName} size="lg" />}
                name={item.candidateName}
                about={item.roleTitle}
                at={item.lastAt}
                last={item.lastBody}
                isLastMine={item.lastSide === 'hiring'}
                unread={item.unread}
                needsAnswer={item.needsAnswer}
                isCurrent={open?.applicationId === item.applicationId}
              />
            ))}
          </InboxList>
        )
      }
    >
      {open ? (
        <OpenConversation application={open} />
      ) : (
        <EmptyState
          art="messages"
          tall
          title={
            conversations.some((item) => item.unread > 0)
              ? 'You have something new to read'
              : 'Choose a conversation'
          }
        >
          To write to someone new, open them from Applicants.
        </EmptyState>
      )}
    </Inbox>
  );
}

function OpenConversation({ application }: { application: ApplicationDetail }) {
  const { applicationId, candidateName, messages, paged, stage } = application;
  const isOlder = paged.messagesBefore !== undefined;
  const isUnread = !isOlder && messages.some((message) => message.isUnread);
  return (
    <InboxThread
      data-testid="open-conversation"
      backHref="/hiring/messages"
      mark={<Avatar name={candidateName} />}
      title={candidateName}
      about={application.roleTitle}
      badge={<Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge>}
      action={
        <ButtonLink href={`/hiring/applications/${applicationId}`} size="sm">
          Application<span className="visually-hidden">: {candidateName}</span>
        </ButtonLink>
      }
      startAtEnd={!isOlder}
      reply={
        <InboxReply>
          <HiringMessageForm applicationId={applicationId} />
        </InboxReply>
      }
    >
      {isUnread ? <ThreadSeenMarker applicationId={applicationId} side="hiring" /> : null}
      {messages.length > 0 || isOlder ? (
        <Thread
          messages={messages}
          mine="hiring"
          path="/hiring/messages"
          query={`application=${applicationId}`}
          hasOlder={application.hasOlderMessages}
          isOlder={isOlder}
        />
      ) : (
        <p className={styles.pad}>Nobody has written yet.</p>
      )}
    </InboxThread>
  );
}
