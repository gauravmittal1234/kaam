import Link from 'next/link';
import {
  Avatar,
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  Icon,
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
import { Thread, type ThreadEvent } from './parts';

// --- conversations --------------------------------------------------------------------------

export function MessagesView({
  conversations,
  open,
  hasRole = true,
}: {
  conversations: Conversation[];
  /** Without one there are no applicants to open. */
  hasRole?: boolean;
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
              <ButtonLink
                href={hasRole ? '/hiring/applicants' : '/hiring/roles/new'}
                variant="primary"
              >
                {hasRole ? 'See applicants' : 'Post a role'}
              </ButtonLink>
            }
          >
            {hasRole
              ? 'Open an applicant and write to them. They read it in Rolish, and their answers come back here.'
              : 'Post a role first. When people apply you write to them here, and their answers come back here.'}
          </EmptyState>
        </Card>
      </Stack>
    );
  }
  // Somebody nobody has written to yet is open: they are in the list too, on top.
  const isNew =
    open !== null && !conversations.some((item) => item.applicationId === open.applicationId);
  return (
    <Inbox
      href="/hiring/messages"
      isOpen={open !== null}
      list={
        <InboxList title="Conversations" hideTitle data-testid="conversations">
          {isNew ? (
            <InboxRow
              testId="conversation-row"
              href={`/hiring/messages?application=${open.applicationId}`}
              mark={<Avatar name={open.candidateName} size="lg" />}
              name={open.candidateName}
              about={open.roleTitle}
              at={null}
              last="New message"
              unread={0}
              isCurrent
            />
          ) : null}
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

/** What happened besides the messages, as the company knows it. */
function eventsOf(application: ApplicationDetail): ThreadEvent[] {
  const { stage, stageChangedAt, receivedAt, candidateName } = application;
  return [
    { id: 'received', text: `${candidateName}’s pitch arrived.`, at: receivedAt },
    ...(stage === 'new'
      ? []
      : [{ id: 'stage', text: `Stage now: ${STAGE_LABEL[stage]}.`, at: stageChangedAt }]),
  ];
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
      open={{ href: `/hiring/applications/${applicationId}`, label: 'Application' }}
      startAtEnd={!isOlder}
      reply={
        <InboxReply>
          <HiringMessageForm applicationId={applicationId} />
        </InboxReply>
      }
    >
      {isUnread ? <ThreadSeenMarker applicationId={applicationId} side="hiring" /> : null}
      {isOlder ? null : (
        <Link href={`/hiring/applications/${applicationId}`} className={styles.idea}>
          <span>{candidateName}’s idea for you</span>
          <strong>{application.caseStudyTitle ?? application.emailSubject}</strong>
          <span>
            Read it <Icon name="next" size="sm" />
          </span>
        </Link>
      )}
      <Thread
        messages={messages}
        events={eventsOf(application)}
        mine="hiring"
        path="/hiring/messages"
        query={`application=${applicationId}`}
        hasOlder={application.hasOlderMessages}
        isOlder={isOlder}
      />
    </InboxThread>
  );
}
