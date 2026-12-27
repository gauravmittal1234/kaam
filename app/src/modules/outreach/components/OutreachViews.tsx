import type { ReactNode } from 'react';
import Link from 'next/link';
import { Badge, ButtonLink, Card, CardHeader, EmptyState, Icon } from '@/components/ui';
import { ConnectPanel } from '@/modules/mailbox/components';
import {
  CANCEL_REASON_TEXT,
  CATEGORY_SOURCE_TEXT,
  EVENT_LABEL,
  formatDay,
  formatDayTime,
  MESSAGE_STATUS_LABEL,
  MESSAGE_STATUS_TONE,
  plural,
  STAGE_TONE,
} from '../format';
import {
  FUNNEL_LINE,
  OUTREACH_SENDS_PER_DAY,
  REPLY_CATEGORY_LABEL,
  STAGE_LABEL,
  type Conversation,
  type Funnel as FunnelCounts,
  type MailStatus,
  type MessageView,
  type TrackerPitch,
  type TrackerStage,
} from '../types';
import {
  ActionButton,
  AutoRefresh,
  CategoryForm,
  ChannelButtons,
  DraftEditor,
  PageToggle,
  ReplyBox,
  SeenMarker,
  SettleButtons,
  StageForm,
} from './OutreachControls';
import styles from './outreach.module.css';

const RECIPIENT_LABEL = {
  hiring_manager: 'Hiring manager',
  recruiter: 'Recruiter',
  founder: 'Founder',
  careers_inbox: 'Careers inbox',
} as const;

const who = (message: MessageView) =>
  message.toName ? `${message.toName} (${message.toEmail})` : message.toEmail;

// ---------------------------------------------------------------------------
// Funnel
// ---------------------------------------------------------------------------

/** Counts per stage. Counts only: no rates, no comparisons. */
export function Funnel({
  funnel,
  current,
}: {
  funnel: FunnelCounts;
  current?: TrackerStage | null;
}) {
  const side: TrackerStage[] = ['not_a_fit', 'withdrawn'];
  return (
    <>
      <ol className={styles.funnel} aria-label="Pitches by stage" data-testid="funnel">
        {FUNNEL_LINE.map((stage) => (
          <li key={stage}>
            <Link
              href={`/tracker?stage=${stage}`}
              aria-current={current === stage ? 'true' : undefined}
              data-testid={`funnel-${stage}`}
            >
              <span className={styles.funnelCount}>{funnel[stage].toLocaleString('en-IN')}</span>
              <span className={styles.funnelLabel}>{STAGE_LABEL[stage]}</span>
            </Link>
          </li>
        ))}
      </ol>
      <p className={`${styles.small} ${styles.funnelSide}`}>
        {side.map((stage, index) => (
          <span key={stage}>
            {index > 0 ? ' · ' : ''}
            <Link href={`/tracker?stage=${stage}`}>
              {STAGE_LABEL[stage]}: {funnel[stage].toLocaleString('en-IN')}
            </Link>
          </span>
        ))}
        {' · '}Each pitch is counted once, at the stage it is in now.
      </p>
    </>
  );
}

/** Why nothing can be sent, and the way to fix it. `returnTo` is the page this is on. */
function MailNotice({ mail, returnTo }: { mail: MailStatus; returnTo: string }) {
  if (mail.state === 'ready') return null;
  if (mail.state === 'off') {
    return (
      <p className={styles.notice} data-testid="mail-state">
        <Icon name="info" size="sm" />
        <span>Sending is switched off right now. You can still draft and approve.</span>
      </p>
    );
  }
  return (
    <div data-testid="mail-state">
      <ConnectPanel returnTo={returnTo} address={mail.address} />
    </div>
  );
}

/** A send Gmail never confirmed: the candidate looks, and says. */
function SettleCard({ message }: { message: MessageView }) {
  return (
    <div className={styles.settle} role="group" aria-label="Settle this send" data-testid="settle">
      <h3>Did this email go?</h3>
      <p className={styles.small}>
        Rolish sent this to {who(message)}, but your mailbox never confirmed it. Open your Sent
        folder and look for the subject “{message.subject}”.
      </p>
      <SettleButtons messageId={message.id} />
      <p className={styles.small}>
        If you say it is not there, Rolish looks in your mailbox once more first. Nothing goes out
        again until you press Send yourself.
      </p>
    </div>
  );
}

const SETTLED_TEXT =
  'You told Rolish this one is in your Sent folder. Rolish has not found it there yet and cannot see replies to it, so watch your own inbox. Follow-ups wait until it is found.';

// ---------------------------------------------------------------------------
// The send card on the pitch screen
// ---------------------------------------------------------------------------

export interface SendCardProps {
  pitchId: number;
  mail: MailStatus;
  /** True when mail goes to the development mailbox and not to a person. */
  isDevMailbox: boolean;
  first: MessageView | null;
  sentAt: Date | null;
  hasVoiceIntro: boolean;
  /** The screen says, above this card, that the pitch also goes to the hiring team on Rolish. */
  rolishNoticeShown?: boolean;
  /** Why nothing can be sent to this company for now. The button is not shown. */
  holdText?: string | null;
}

/** Shown under "Approved": what pressing Send does, and the button. */
export function SendCard({
  pitchId,
  mail,
  isDevMailbox,
  first,
  sentAt,
  hasVoiceIntro,
  rolishNoticeShown = false,
  holdText = null,
}: SendCardProps) {
  // The email can go between two reads of the same screen: the message then says "sent"
  // a moment before the pitch does. Believe the message, and read the screen again.
  const wentAt = sentAt ?? (first?.status === 'sent' ? first.sentAt : null);
  if (wentAt) {
    return (
      <>
        {sentAt ? null : <AutoRefresh />}
        <p className={`${styles.notice} ${styles.good}`} role="status" data-testid="sent">
          <Icon name="check" size="sm" />
          <span>
            Sent on {formatDayTime(wentAt)}
            {first ? ` to ${who(first)}` : ''}. This pitch can no longer be changed.
          </span>
        </p>
        {first?.isSettled ? (
          <p className={styles.notice} data-testid="settled">
            <Icon name="info" size="sm" />
            <span>{SETTLED_TEXT}</span>
          </p>
        ) : null}
        <div className={styles.row}>
          <ButtonLink href={`/tracker/${pitchId}`} variant="primary" size="sm">
            Open in the tracker
          </ButtonLink>
        </div>
      </>
    );
  }
  if (first?.isInDoubt) {
    return (
      <>
        {/* Rolish looks in the mailbox before it takes either answer, so it must be connected. */}
        {mail.state === 'needs_reconnect' ? (
          <MailNotice mail={mail} returnTo={`/pitches/${pitchId}`} />
        ) : null}
        <div id="send" className={styles.anchor}>
          <SettleCard message={first} />
        </div>
      </>
    );
  }
  if (first?.status === 'queued') {
    return (
      <p className={`${styles.notice} ${styles.info}`} role="status" data-testid="sending">
        <Icon name="info" size="sm" />
        <span>{first.failure ?? 'Sending. This usually takes a few seconds.'}</span>
        <AutoRefresh />
      </p>
    );
  }
  if (holdText) {
    return (
      <p className={styles.notice} data-testid="pitch-on-hold">
        <Icon name="info" size="sm" />
        <span>{holdText}</span>
      </p>
    );
  }
  return (
    <>
      {first?.status === 'failed' && first.failure ? (
        <p className={`${styles.notice} ${styles.bad}`} role="alert" data-testid="send-failure">
          <Icon name="alert" size="sm" />
          <span>{first.failure}</span>
        </p>
      ) : null}
      <h3 id="send" className={styles.anchor}>
        When you press Send
      </h3>
      <ul className={styles.points}>
        <li>
          {isDevMailbox
            ? 'This is a development build: the email goes to the development mailbox, not to a real person.'
            : mail.address
              ? `The email goes from ${mail.address} to the recipients you approved.`
              : 'The email goes from your own mailbox to the recipients you approved.'}
        </li>
        <li>
          One line is added under your text: “The case study is also online:” and a link to a page
          that shows the case study{hasVoiceIntro ? ' and your voice intro' : ''}, and nothing else
          about you. You can turn that page off at any time.
        </li>
        <li>The case study and the resume are attached as plain text files.</li>
        <li>
          No tracking image is added. We count visits to the page link only, never who opened the
          email.
        </li>
        <li>Follow-ups are drafted for you when they are due. Each one waits for your approval.</li>
      </ul>
      <MailNotice mail={mail} returnTo={`/pitches/${pitchId}`} />
      {mail.state === 'ready' ? (
        <div className={styles.row}>
          <ActionButton
            action={rolishNoticeShown ? 'sendPitchAndRolish' : 'sendPitch'}
            id={pitchId}
            variant="primary"
            size="md"
            testId="send-pitch"
          >
            Send now
          </ActionButton>
        </div>
      ) : null}
      <p className={styles.small}>
        You can send up to {OUTREACH_SENDS_PER_DAY} messages in 24 hours.
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// One pitch on the tracker
// ---------------------------------------------------------------------------

function StageLine({ stage }: { stage: TrackerStage }) {
  const at = FUNNEL_LINE.indexOf(stage);
  return (
    <ol className={styles.stages} aria-label="Stage">
      {FUNNEL_LINE.map((item, index) => (
        <li
          key={item}
          aria-current={item === stage ? 'step' : undefined}
          data-state={at >= 0 && index < at ? 'done' : undefined}
        >
          {STAGE_LABEL[item]}
        </li>
      ))}
      {at < 0 ? <li aria-current="step">{STAGE_LABEL[stage]}</li> : null}
    </ol>
  );
}

function Letter({ message, testId }: { message: MessageView; testId?: string }) {
  return (
    <div className={styles.letter}>
      <div className={styles.letterHead}>
        <strong>{message.subject}</strong>
        <span>
          To {who(message)}
          {message.ccEmail ? ` · CC ${message.ccEmail}` : ''}
        </span>
      </div>
      <div className={styles.letterBody} data-testid={testId}>
        {message.body}
      </div>
    </div>
  );
}

/** Shown while a draft still says exactly what a connected assistant saved. */
function AssistantNote({ appName }: { appName: string }) {
  return (
    <p className={`${styles.notice} ${styles.info}`} data-testid="assistant-note">
      <Icon name="info" size="sm" />
      <span>
        Drafted by your assistant ({appName}). Rolish has not checked what it says against your
        profile, so read every line before you approve it.
      </span>
    </p>
  );
}

function FollowUp({
  message,
  mail,
  assistant,
  areRepliesUnseen,
}: {
  message: MessageView;
  mail: MailStatus;
  assistant?: string;
  areRepliesUnseen: boolean;
}) {
  const { status } = message;
  const hasText = message.subject !== null && message.body !== null;
  return (
    <li className={styles.followUp} data-testid="follow-up" data-status={status}>
      <div className={styles.followUpHead}>
        <h3>
          Follow-up {message.step} · {message.toName ?? message.toEmail}
          {message.recipientType ? ` · ${RECIPIENT_LABEL[message.recipientType]}` : ''}
        </h3>
        <Badge tone={MESSAGE_STATUS_TONE[status]}>{MESSAGE_STATUS_LABEL[status]}</Badge>
      </div>

      {status === 'planned' ? (
        <>
          <p className={styles.small}>
            To {who(message)}. {message.dueAt ? `Due ${formatDay(message.dueAt)}. ` : ''}
            {areRepliesUnseen
              ? 'It waits until Rolish can see replies to this pitch.'
              : 'A draft is written for you when it is due. It is never sent without your approval.'}
          </p>
          {message.draftFailure ? (
            <p className={styles.notice} data-testid="draft-failure">
              <Icon name="alert" size="sm" />
              <span>{message.draftFailure}</span>
            </p>
          ) : null}
          <div className={styles.row}>
            <ActionButton action="requestDraft" id={message.id}>
              Draft it now
            </ActionButton>
            <ActionButton action="discardDraft" id={message.id} variant="ghost">
              Skip this follow-up
            </ActionButton>
          </div>
          <DraftEditor messageId={message.id} subject="" body="" label="Write it yourself" />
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
                      “{item.quote}” — {item.sourceLabel}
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
            ) : null}
            <ActionButton action="discardDraft" id={message.id} variant="ghost">
              Skip this follow-up
            </ActionButton>
          </div>
          <DraftEditor
            messageId={message.id}
            subject={message.subject ?? ''}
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
          {message.cancelReason ? CANCEL_REASON_TEXT[message.cancelReason] : 'Cancelled.'}
        </p>
      ) : null}
    </li>
  );
}

const OPEN = ['planned', 'drafting', 'needs_approval', 'approved', 'failed', 'queued'];

export function TrackerDetail({
  view,
  mail,
  assistantDrafts = {},
  children,
}: {
  view: TrackerPitch;
  mail: MailStatus;
  /** Message id to app name, for drafts a connected assistant wrote. */
  assistantDrafts?: Record<number, string>;
  /** Cards that need the candidate first, such as interviews and offers: right under the head. */
  children?: ReactNode;
}) {
  const sent = view.sentAt !== null;
  const openFollowUps = view.followUps.filter((item) => OPEN.includes(item.status)).length;
  return (
    <div className={styles.stack}>
      <Link href="/tracker" className={styles.back}>
        ← Tracker
      </Link>
      <Card>
        <div className={styles.head}>
          <div className={styles.row}>
            <Badge tone={STAGE_TONE[view.stage]}>
              <span data-testid="tracker-stage">{STAGE_LABEL[view.stage]}</span>
            </Badge>
          </div>
          <h1>{view.roleTitle}</h1>
          <p className={styles.small}>{view.companyName}</p>
          <StageLine stage={view.stage} />
          <div className={styles.row}>
            <ButtonLink href={`/pitches/${view.pitchId}`} size="sm">
              Open the pitch
            </ButtonLink>
            {sent ? (
              <ButtonLink href={`/messages/${view.pitchId}`} size="sm">
                Messages
                {view.replyCount > 0 ? ` (${plural(view.replyCount, 'reply', 'replies')})` : ''}
              </ButtonLink>
            ) : null}
          </div>
        </div>
      </Card>

      {children}

      {!sent && view.appliedAt ? (
        <Card data-testid="applied-on-rolish">
          <EmptyState
            title="You applied through Rolish"
            action={
              <ButtonLink href={`/apply/${view.pitchId}`} variant="quiet">
                See what you sent
              </ButtonLink>
            }
          >
            The hiring team has had this pitch since {formatDay(view.appliedAt)}. No email went out,
            so there are no follow-ups or page views to show.
          </EmptyState>
        </Card>
      ) : !sent ? (
        <Card>
          <EmptyState
            title={view.stage === 'approved' ? 'Approved, not sent yet' : 'Not sent yet'}
            action={
              <ButtonLink href={`/pitches/${view.pitchId}`} variant="primary">
                {view.stage === 'approved' ? 'Open the pitch to send it' : 'Review and approve it'}
              </ButtonLink>
            }
          >
            {view.stage === 'approved'
              ? 'You approved this pitch. Open it and press Send when you are ready.'
              : 'Review the pitch and approve the exact words. Then you can send it. Its timeline starts here once it has gone.'}
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card data-testid="follow-ups">
            <CardHeader
              title="Follow-ups"
              subtitle="Each one is drafted when due, and goes only after you approve it and press Send. A reply cancels the ones still waiting."
              actions={
                openFollowUps > 0 ? (
                  <ActionButton
                    action="cancelFollowUps"
                    id={view.pitchId}
                    variant="ghost"
                    confirm="Cancel every follow-up that has not gone out?"
                  >
                    Cancel all
                  </ActionButton>
                ) : undefined
              }
            />
            <div
              className={
                view.followUps.length > 0 && mail.state !== 'ready' ? styles.section : undefined
              }
            >
              {view.followUps.length > 0 ? (
                <MailNotice mail={mail} returnTo={`/tracker/${view.pitchId}`} />
              ) : null}
            </div>
            {openFollowUps > 0 && view.areRepliesUnseen ? (
              <div className={styles.section}>
                <p className={styles.notice} data-testid="replies-unseen">
                  <Icon name="alert" size="sm" />
                  <span>
                    Rolish has not found an email of this pitch in your mailbox, so it cannot tell
                    whether anyone replied. Follow-ups wait, so that nobody who already answered
                    gets another email. Rolish looks again every few minutes. Check your own inbox:
                    if someone replied, set the stage below.
                  </span>
                </p>
              </div>
            ) : null}
            {view.followUps.length === 0 ? (
              <EmptyState title="No follow-ups for this pitch" headingLevel={3}>
                Everyone you chose was on the first email, so there is nobody left to follow up
                with.
              </EmptyState>
            ) : (
              <ul className={styles.list}>
                {view.followUps.map((message) => (
                  <FollowUp
                    key={message.id}
                    message={message}
                    mail={mail}
                    assistant={assistantDrafts[message.id]}
                    areRepliesUnseen={view.areRepliesUnseen}
                  />
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Stage"
              subtitle="“Sent” and “Replied” are set for you, and so are interviews and offers made on Rolish. The rest you set yourself."
            />
            <div className={styles.section}>
              <StageForm pitchId={view.pitchId} current={view.stage} />
            </div>
          </Card>

          {view.page ? (
            <Card data-testid="pitch-page-card">
              <CardHeader
                title="Your pitch page"
                subtitle="The link in your email. It shows the case study and, if you included it, your voice intro. Nothing else."
              />
              <div className={styles.section}>
                <p className={styles.pageUrl}>
                  {view.page.isEnabled ? (
                    <a
                      href={view.page.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="page-link"
                    >
                      {view.page.url}
                    </a>
                  ) : (
                    <span>{view.page.url}</span>
                  )}
                </p>
                <p data-testid="page-views">
                  {view.page.viewCount === 0
                    ? 'No views yet.'
                    : `${plural(view.page.viewCount, 'view')}${
                        view.page.lastViewedAt
                          ? `, the latest on ${formatDayTime(view.page.lastViewedAt)}`
                          : ''
                      }.`}
                </p>
                <p className={styles.small}>
                  A view may be an automated scanner, not a person: mail systems often open links to
                  check them. We count visits and their times only. We do not record who looked, and
                  we do not track whether the email itself was opened.
                </p>
                {!view.page.isEnabled ? (
                  <p className={styles.notice} data-testid="page-off">
                    <Icon name="info" size="sm" />
                    <span>The page is off. Anyone who opens the link sees “not found”.</span>
                  </p>
                ) : null}
                <div className={styles.row}>
                  <PageToggle pitchId={view.pitchId} isEnabled={view.page.isEnabled} />
                </div>
              </div>
            </Card>
          ) : null}

          {view.channelText ? (
            <Card>
              <CardHeader
                title="LinkedIn and WhatsApp"
                subtitle="You send these yourself, from your own account. Rolish does not log in to, read or send on either. It only notes that you pressed the button."
              />
              <div className={styles.section}>
                <ChannelButtons pitchId={view.pitchId} text={view.channelText} />
              </div>
            </Card>
          ) : null}

          <Card data-testid="timeline">
            <CardHeader title="Timeline" subtitle="Newest first" />
            <ol className={styles.timeline}>
              {view.timeline.map((event) => (
                <li key={event.id} data-kind={event.kind}>
                  <strong>{EVENT_LABEL[event.kind]}</strong>
                  {event.detail ? <span className={styles.small}>{event.detail}</span> : null}
                  <time className={styles.small} dateTime={event.occurredAt.toISOString()}>
                    {formatDayTime(event.occurredAt)}
                  </time>
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One conversation
// ---------------------------------------------------------------------------

export function ConversationView({
  conversation,
  mail,
  canUseAi,
  assistantDrafts = {},
}: {
  conversation: Conversation;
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
  return (
    <div className={styles.stack}>
      {hasUnread ? <SeenMarker pitchId={conversation.pitchId} /> : null}
      <Link href="/messages" className={styles.back}>
        ← Messages
      </Link>
      <Card>
        <div className={styles.head}>
          <div className={styles.row}>
            <Badge tone={STAGE_TONE[conversation.stage]}>{STAGE_LABEL[conversation.stage]}</Badge>
          </div>
          <h1>{conversation.roleTitle}</h1>
          <p className={styles.small}>{conversation.companyName}</p>
          <div className={styles.row}>
            <ButtonLink href={`/tracker/${conversation.pitchId}`} size="sm">
              Open in the tracker
            </ButtonLink>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Conversation"
          subtitle="What you sent through Rolish for this pitch, and what came back on those threads."
        />
        <ol className={styles.thread} data-testid="thread">
          {conversation.entries.map((entry) =>
            entry.type === 'sent' ? (
              <li key={`m${entry.message.id}`} className={`${styles.bubble} ${styles.mine}`}>
                <span className={styles.bubbleMeta}>You · {formatDayTime(entry.at)}</span>
                <Letter message={entry.message} />
              </li>
            ) : (
              <li key={`r${entry.reply.id}`} className={styles.bubble} data-testid="reply">
                <span className={styles.bubbleMeta}>
                  {entry.reply.isDeleted
                    ? 'A reply'
                    : entry.reply.fromName
                      ? `${entry.reply.fromName} (${entry.reply.fromAddress})`
                      : entry.reply.fromAddress}{' '}
                  · {formatDayTime(entry.at)}
                </span>
                <div className={styles.letter}>
                  {/* Text from outside: rendered as text, never as markup. */}
                  <div className={styles.letterBody} data-testid="reply-body">
                    {entry.reply.body}
                  </div>
                </div>
                <div className={styles.row}>
                  <Badge>
                    <span data-testid="reply-category">
                      {REPLY_CATEGORY_LABEL[entry.reply.category]}
                    </span>
                  </Badge>
                  <span className={styles.small}>
                    {CATEGORY_SOURCE_TEXT[entry.reply.categorySource]}
                  </span>
                </div>
                <details className={styles.editor}>
                  <summary>Change the category</summary>
                  <div className={styles.editorBody}>
                    <CategoryForm replyId={entry.reply.id} current={entry.reply.category} />
                  </div>
                </details>
              </li>
            ),
          )}
        </ol>
      </Card>

      <Card data-testid="reply-card">
        <CardHeader
          title="Reply"
          subtitle={
            replyTo ? (
              <span data-testid="reply-to">{`To ${addressee}, on the same thread.`}</span>
            ) : undefined
          }
        />
        {!replyTo ? (
          <EmptyState
            title={
              conversation.entries.some((entry) => entry.type === 'reply' && entry.reply.isDeleted)
                ? 'Answer this one from your own mailbox'
                : 'Nobody has replied yet'
            }
            headingLevel={3}
          >
            {conversation.entries.some((entry) => entry.type === 'reply' && entry.reply.isDeleted)
              ? 'Rolish deleted what it had read when you disconnected your Gmail. A new reply shows here if you connect the same address again.'
              : 'When someone writes back, you can answer here. Follow-ups to other people are on the tracker.'}
          </EmptyState>
        ) : (
          <div className={styles.section}>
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
          </div>
        )}
      </Card>
    </div>
  );
}
