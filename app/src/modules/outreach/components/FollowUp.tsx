import { Avatar, Badge, Icon } from '@/components/ui';
import { BrokenRules } from '@/modules/email-rules/components';
import {
  CANCEL_REASON_TEXT,
  formatDay,
  formatDayTime,
  MESSAGE_STATUS_LABEL,
  MESSAGE_STATUS_TONE,
  plural,
} from '../format';
import type { MailStatus, MessageView } from '../types';
import { ActionButton, AutoRefresh, DraftEditor } from './OutreachControls';
import { OwnDraft } from './OwnDraft';
import { ComposeActions } from './SendByHand';
import { AssistantNote, Letter, RECIPIENT_LABEL, SettleCard, SETTLED_TEXT } from './parts';
import styles from './outreach.module.css';

/** Why this email is here already: the address it first went to did not work. */
function Replacement({
  message,
  replaces: { name, staleName, carriesFiles },
}: {
  message: MessageView;
  replaces: NonNullable<MessageView['replaces']>;
}) {
  return (
    <div className={`${styles.notice} ${styles.info}`} data-testid="next-person">
      <Icon name="info" size="sm" />
      <div>
        <p>
          The address for {name} did not work, so this is your email made ready for{' '}
          {message.toName ?? message.toEmail}.
          {carriesFiles ? ' The case study and your resume go with it.' : ''}
        </p>
        {staleName ? (
          <p>
            <b>It still says “{staleName}”.</b> Edit the text before you approve it.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** One follow-up, wherever it stands: planned, drafted, approved, sent or cancelled. */
export function FollowUp({
  message,
  mail,
  assistant,
  areRepliesUnseen,
  isForOwnAi = false,
}: {
  message: MessageView;
  mail: MailStatus;
  assistant?: string;
  areRepliesUnseen: boolean;
  /** They left their writing to their own AI, so Rolish does not draft it when it is due. */
  isForOwnAi?: boolean;
}) {
  const { status } = message;
  const hasText = message.subject !== null && message.body !== null;
  return (
    <li className={styles.followUp} data-testid="follow-up" data-status={status}>
      <div className={styles.followUpHead}>
        <Avatar name={message.toName ?? message.toEmail} size="md" />
        <h3>
          {message.toName ?? message.toEmail}
          <span>
            <span className="visually-hidden">, </span>
            {message.replaces
              ? `Instead of ${message.replaces.name}`
              : message.again
                ? 'A second email, in the same thread'
                : `Follow-up ${message.step}`}
            {message.recipientType ? ` · ${RECIPIENT_LABEL[message.recipientType]}` : ''}
          </span>
        </h3>
        <Badge tone={MESSAGE_STATUS_TONE[status]}>{MESSAGE_STATUS_LABEL[status]}</Badge>
      </div>

      {status === 'planned' ? (
        <>
          <p className={styles.small}>
            {message.dueAt
              ? isForOwnAi
                ? `Due on ${formatDay(message.dueAt)}. Your own AI writes it. `
                : `Rolish drafts it on ${formatDay(message.dueAt)}. `
              : ''}
            {areRepliesUnseen
              ? 'It waits until Rolish can see replies to this pitch.'
              : 'It is never sent without your approval.'}
          </p>
          {message.draftFailure ? (
            <p className={styles.notice} data-testid="draft-failure">
              <Icon name="alert" size="sm" />
              <span>{message.draftFailure}</span>
            </p>
          ) : null}
          {isForOwnAi ? <OwnDraft of="follow_up" id={message.id} isOpen /> : null}
          <div className={styles.row}>
            <ActionButton
              action="requestDraft"
              id={message.id}
              variant={isForOwnAi ? 'ghost' : undefined}
            >
              {isForOwnAi ? 'Let Rolish draft it' : 'Draft it now'}
            </ActionButton>
            <ActionButton action="discardDraft" id={message.id} variant="ghost">
              Skip this follow-up
            </ActionButton>
          </div>
          <DraftEditor
            messageId={message.id}
            subject={message.again?.subject ?? ''}
            isSubjectFixed={message.again !== undefined}
            body=""
            label="Write it yourself"
          />
          {isForOwnAi ? null : <OwnDraft of="follow_up" id={message.id} />}
        </>
      ) : null}

      {status === 'drafting' ? (
        <p className={`${styles.notice} ${styles.info}`} role="status">
          <Icon name="info" size="sm" />
          <span>Being drafted and checked against your profile. This can take a minute.</span>
          <AutoRefresh seconds={3} />
        </p>
      ) : null}

      {(status === 'needs_approval' || status === 'approved' || status === 'failed') && hasText ? (
        <>
          {message.replaces ? <Replacement message={message} replaces={message.replaces} /> : null}
          <BrokenRules broken={message.brokenRules} />
          <Letter message={message} testId="follow-up-body" />
          {assistant ? (
            <AssistantNote appName={assistant} />
          ) : message.isEdited ? (
            <p className={styles.small} data-testid="edited-note">
              You changed this text. Your changes were not checked against your profile.
            </p>
          ) : null}
          {message.evidence.length > 0 ? (
            <details className={styles.editor}>
              <summary>
                {plural(message.evidence.length, 'checked claim')} and the words that back{' '}
                {message.evidence.length === 1 ? 'it' : 'them'}
              </summary>
              <ul className={`${styles.evidence} ${styles.editorBody}`}>
                {message.evidence.map((item, index) => (
                  <li key={index}>
                    <span>{item.claim}</span>
                    <span className={styles.quote}>
                      “{item.quote}” ({item.sourceLabel})
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {status === 'failed' && message.failure ? (
            <p className={`${styles.notice} ${styles.bad}`} role="alert">
              <Icon name="alert" size="sm" />
              <span>{message.failure}</span>
            </p>
          ) : null}
          {status === 'approved' && message.approvedAt ? (
            <p className={`${styles.notice} ${styles.good}`} role="status">
              <Icon name="check" size="sm" />
              <span>
                Approved on {formatDayTime(message.approvedAt)}. Not sent yet
                {areRepliesUnseen
                  ? ': it waits until Rolish can see replies to this pitch.'
                  : mail.state === 'off'
                    ? ': send it from your own email.'
                    : ': press Send when you are ready.'}
              </span>
            </p>
          ) : null}
          <div className={styles.row}>
            {status === 'needs_approval' ? (
              <ActionButton
                action="approveDraft"
                id={message.id}
                seen={message.fingerprint}
                variant="primary"
                testId="approve-follow-up"
              >
                Approve this exact text
              </ActionButton>
            ) : mail.state === 'ready' && !areRepliesUnseen ? (
              <ActionButton
                key="send"
                action="sendDraft"
                id={message.id}
                variant="primary"
                testId="send-follow-up"
              >
                {status === 'failed' ? 'Send again' : 'Send now'}
              </ActionButton>
            ) : mail.state === 'off' ? (
              <ComposeActions
                email={{
                  to: message.toEmail,
                  cc: message.ccEmail,
                  subject: message.subject ?? '',
                  body: message.body ?? '',
                }}
              />
            ) : null}
            <ActionButton action="discardDraft" id={message.id} variant="ghost">
              Skip this follow-up
            </ActionButton>
          </div>
          <DraftEditor
            messageId={message.id}
            subject={message.subject ?? ''}
            isSubjectFixed={message.again !== undefined}
            body={message.body ?? ''}
            label="Edit the text"
          />
        </>
      ) : null}

      {message.isInDoubt ? <SettleCard message={message} /> : null}
      {status === 'queued' && !message.isInDoubt ? (
        <p className={`${styles.notice} ${styles.info}`} role="status">
          <Icon name="info" size="sm" />
          <span>{message.failure ?? 'Sending.'}</span>
          <AutoRefresh />
        </p>
      ) : null}

      {status === 'sent' && hasText ? (
        <>
          <p className={styles.small}>
            Sent {message.sentAt ? formatDayTime(message.sentAt) : ''}
            {message.hasBounced ? '. It came back undelivered: the address did not work.' : '.'}
          </p>
          {message.isSettled ? <p className={styles.small}>{SETTLED_TEXT}</p> : null}
          <Letter message={message} />
        </>
      ) : null}

      {status === 'skipped' ? <p className={styles.small}>You skipped this one.</p> : null}
      {status === 'cancelled' ? (
        <p className={styles.small}>
          {message.cancelReason
            ? CANCEL_REASON_TEXT[message.cancelReason]
            : message.again
              ? 'Cancelled because the address did not work.'
              : 'Cancelled.'}
        </p>
      ) : null}
    </li>
  );
}
