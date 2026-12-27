import { Fragment, type ReactNode } from 'react';
import {
  Avatar,
  Badge,
  ButtonLink,
  CompanyMark,
  Icon,
  InboxAbout,
  InboxReply,
  InboxThread,
} from '@/components/ui';
import { CATEGORY_SOURCE_TEXT, formatDayTime, STAGE_TONE } from '../format';
import {
  REPLY_CATEGORY_LABEL,
  STAGE_LABEL,
  type Conversation,
  type MailStatus,
  type MessageView,
} from '../types';
import {
  ActionButton,
  AutoRefresh,
  CategoryForm,
  DraftEditor,
  NewestInView,
  ReplyBox,
  SeenMarker,
} from './OutreachControls';
import { AssistantNote, Letter, MailNotice, SettleCard, who } from './parts';
import { splitPageLinks } from './page-links';
import styles from './outreach.module.css';
import own from './messages.module.css';

/** What was sent for one pitch and what came back, with the reply at the bottom. */
export function ConversationView({
  conversation,
  mail,
  canUseAi,
  assistantDrafts = {},
  logo,
}: {
  conversation: Conversation;
  logo?: string | null;
  mail: MailStatus;
  canUseAi: boolean;
  /** Message id to app name, for drafts a connected assistant wrote. */
  assistantDrafts?: Record<number, string>;
}) {
  const { draft, replyTo } = conversation;
  // The heading names the person the letter below it goes to. Before there is a letter,
  // that is the latest person who wrote back.
  const isWritten = draft !== null && !(draft.status === 'planned' && !draft.body);
  const latest =
    replyTo && (replyTo.name ? `${replyTo.name} (${replyTo.address})` : replyTo.address);
  const addressee = isWritten ? who(draft) : latest;
  const hasNewerReply = isWritten && replyTo !== null && replyTo.address !== draft.toEmail;
  const hasUnread = conversation.entries.some(
    (entry) => entry.type === 'reply' && entry.reply.isUnread,
  );
  const isDeleted = conversation.entries.some(
    (entry) => entry.type === 'reply' && entry.reply.isDeleted,
  );
  const newest = conversation.entries.length > 1 ? conversation.entries.length - 1 : -1;
  return (
    <InboxThread
      backHref="/messages"
      mark={<CompanyMark name={conversation.companyName} logo={logo} />}
      title={conversation.roleTitle}
      about={conversation.companyName}
      badge={
        <span className={own.besideAbout}>
          <Badge tone={STAGE_TONE[conversation.stage]}>{STAGE_LABEL[conversation.stage]}</Badge>
        </span>
      }
      action={
        <div className={own.besideAbout}>
          <ButtonLink href={`/tracker/${conversation.pitchId}`} size="sm" variant="ghost">
            Application<span className="visually-hidden">: {conversation.roleTitle}</span>
          </ButtonLink>
        </div>
      }
      reply={
        <InboxReply data-testid="reply-card">
          {!replyTo ? (
            <>
              <h2>
                {isDeleted ? 'Answer this one from your own mailbox' : 'Nobody has replied yet'}
              </h2>
              <p className={styles.small}>
                {isDeleted
                  ? 'Rolish deleted what it had read when you disconnected your Gmail. A new reply shows here if you connect the same address again.'
                  : 'You can answer here as soon as someone does.'}
              </p>
            </>
          ) : (
            <>
              <h2 data-testid="reply-to">{`To ${addressee}, on the same thread.`}</h2>
              {conversation.needsAnswer && !isWritten ? (
                <div>
                  <ActionButton
                    action="dismissAnswer"
                    id={conversation.pitchId}
                    variant="ghost"
                    testId="dismiss-answer"
                  >
                    No answer needed
                  </ActionButton>
                </div>
              ) : null}
              <MailNotice mail={mail} returnTo={`/messages/${conversation.pitchId}`} />
              {hasNewerReply ? (
                <p className={`${styles.notice} ${styles.info}`} data-testid="newer-reply">
                  <Icon name="info" size="sm" />
                  <span>
                    {`${latest} wrote after this was started. This one still goes to ${addressee}.`}
                  </span>
                </p>
              ) : null}
              {!draft || (draft.status === 'planned' && !draft.body) ? (
                <>
                  {draft?.draftFailure ? (
                    <p className={styles.notice} data-testid="draft-failure">
                      <Icon name="alert" size="sm" />
                      <span>{draft.draftFailure}</span>
                    </p>
                  ) : null}
                  <ReplyBox pitchId={conversation.pitchId} body="" canUseAi={canUseAi} />
                </>
              ) : draft.status === 'drafting' ? (
                <p className={`${styles.notice} ${styles.info}`} role="status">
                  <Icon name="info" size="sm" />
                  <span>Being drafted and checked against your profile.</span>
                  <AutoRefresh seconds={3} />
                </p>
              ) : draft.isInDoubt ? (
                <SettleCard message={draft} />
              ) : draft.status === 'queued' ? (
                <p className={`${styles.notice} ${styles.info}`} role="status">
                  <Icon name="info" size="sm" />
                  <span>{draft.failure ?? 'Sending.'}</span>
                  <AutoRefresh />
                </p>
              ) : (
                <>
                  <Letter message={draft} testId="reply-draft-body" />
                  {assistantDrafts[draft.id] ? (
                    <AssistantNote appName={assistantDrafts[draft.id] as string} />
                  ) : null}
                  {draft.status === 'failed' && draft.failure ? (
                    <p className={`${styles.notice} ${styles.bad}`} role="alert">
                      <Icon name="alert" size="sm" />
                      <span>{draft.failure}</span>
                    </p>
                  ) : null}
                  {draft.status === 'approved' ? (
                    <p className={`${styles.notice} ${styles.good}`} role="status">
                      <Icon name="check" size="sm" />
                      <span>Approved. Not sent yet: press Send when you are ready.</span>
                    </p>
                  ) : null}
                  <div className={styles.row}>
                    {draft.status === 'needs_approval' ? (
                      <ActionButton
                        action="approveDraft"
                        id={draft.id}
                        seen={draft.fingerprint}
                        variant="primary"
                        testId="approve-reply"
                      >
                        Approve this exact text
                      </ActionButton>
                    ) : mail.state === 'ready' ? (
                      <ActionButton
                        key="send"
                        action="sendDraft"
                        id={draft.id}
                        variant="primary"
                        testId="send-reply"
                      >
                        {draft.status === 'failed' ? 'Send again' : 'Send now'}
                      </ActionButton>
                    ) : null}
                    <ActionButton action="discardDraft" id={draft.id} variant="ghost">
                      Discard
                    </ActionButton>
                  </div>
                  <DraftEditor
                    messageId={draft.id}
                    subject={draft.subject ?? ''}
                    body={draft.body ?? ''}
                    label="Edit the text"
                  />
                </>
              )}
            </>
          )}
        </InboxReply>
      }
    >
      {hasUnread ? <SeenMarker pitchId={conversation.pitchId} /> : null}
      <ol className={own.entries} data-testid="thread" aria-label="Conversation">
        {conversation.entries.map((entry, index) =>
          entry.type === 'sent' ? (
            <li key={`m${entry.message.id}`} className={own.mine}>
              {index === newest ? <NewestInView /> : null}
              <Meta name="You" at={entry.at} />
              <SentLetter message={entry.message} />
            </li>
          ) : (
            <li key={`r${entry.reply.id}`} data-testid="reply">
              {index === newest ? <NewestInView /> : null}
              <Meta
                name={
                  entry.reply.isDeleted
                    ? 'A reply'
                    : entry.reply.fromName
                      ? `${entry.reply.fromName} (${entry.reply.fromAddress})`
                      : entry.reply.fromAddress
                }
                at={entry.at}
                mark={<Avatar name={entry.reply.fromName || entry.reply.fromAddress} size="sm" />}
              />
              {/* Text from outside: rendered as text, never as markup. */}
              <div className={own.bubble} data-testid="reply-body">
                {entry.reply.body}
              </div>
              <details className={own.sorted}>
                <summary>
                  <Badge>
                    <span data-testid="reply-category">
                      {REPLY_CATEGORY_LABEL[entry.reply.category]}
                    </span>
                  </Badge>
                  <span>Change</span>
                  <span className="visually-hidden"> how this reply is sorted</span>
                </summary>
                <div className={styles.editorBody}>
                  <p className={styles.small}>{CATEGORY_SOURCE_TEXT[entry.reply.categorySource]}</p>
                  <CategoryForm replyId={entry.reply.id} current={entry.reply.category} />
                </div>
              </details>
            </li>
          ),
        )}
      </ol>
    </InboxThread>
  );
}

/** An email that has gone, with the address of the pitch's page as a card and not as a long line. */
function SentLetter({ message }: { message: MessageView }) {
  return (
    <div className={own.bubble}>
      <p className={own.subject}>
        <strong>{message.subject}</strong>
        <span>
          To {who(message)}
          {message.ccEmail ? ` · CC ${message.ccEmail}` : ''}
        </span>
      </p>
      {splitPageLinks(message.body ?? '').map((part, index) =>
        part.kind === 'text' ? (
          <Fragment key={index}>{part.text}</Fragment>
        ) : (
          <a key={index} className={own.page} href={part.href} target="_blank" rel="noreferrer">
            <Icon name="file" />
            <span>
              <b>Case study page</b>
              <span>{part.host}</span>
            </span>
            <Icon name="external" size="sm" />
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        ),
      )}
    </div>
  );
}

/** What the conversation is about, beside it on a wide screen. */
export function ConversationAbout({
  conversation,
  logo,
}: {
  conversation: Conversation;
  logo?: string | null;
}) {
  const sent = conversation.entries.filter((entry) => entry.type === 'sent').length;
  const replies = conversation.entries.length - sent;
  return (
    <InboxAbout
      mark={<CompanyMark name={conversation.companyName} logo={logo} size="xl" />}
      title={conversation.roleTitle}
      about={conversation.companyName}
      facts={[
        { label: 'Stage', value: STAGE_LABEL[conversation.stage] },
        { label: 'You wrote', value: `${sent} ${sent === 1 ? 'email' : 'emails'}` },
        { label: 'Replies', value: replies },
      ]}
    >
      <ButtonLink href={`/tracker/${conversation.pitchId}`} block>
        Open application
      </ButtonLink>
    </InboxAbout>
  );
}

function Meta({ name, at, mark }: { name: string; at: Date; mark?: ReactNode }) {
  return (
    <div className={own.meta}>
      {mark}
      <span>
        <strong>{name}</strong> <time dateTime={at.toISOString()}>{formatDayTime(at)}</time>
      </span>
    </div>
  );
}
