import type { ReactNode } from 'react';
import {
  Avatar,
  BackLink,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Frame,
  Icon,
  PageHeader,
  Stack,
  type IconName,
} from '@/components/ui';
import { writeDay } from '@/lib/india-time';
import { SELF_SENT_TEXT } from '@/modules/pitch/types';
import type { EventKind } from '../constants';
import { EVENT_LABEL, formatDay, formatDayTime, plural } from '../format';
import {
  FUNNEL_LINE,
  RECONNECT_PATH,
  STAGE_LABEL,
  type MailStatus,
  type MessageView,
  type TrackerPitch,
  type TrackerStage,
} from '../types';
import { FollowUp } from './FollowUp';
import { ActionButton, ChannelButtons, PageToggle, StageForm } from './OutreachControls';
import { UndoSelfSent } from './SelfSent';
import { MailNotice, RECIPIENT_LABEL, SETTLED_TEXT } from './parts';
import styles from './outreach.module.css';
import own from './application.module.css';

const OPEN = ['planned', 'drafting', 'needs_approval', 'approved', 'failed', 'queued'];
const ENDED: TrackerStage[] = ['closed', 'not_a_fit', 'withdrawn'];

/** The stages to show: the usual line, or, once it has ended, what happened and the end. */
function stagesOf(view: TrackerPitch): TrackerStage[] {
  // One they sent themself may never have been approved here: that step says nothing.
  const before = view.selfSent ? [] : (['approved'] as const);
  if (ENDED.includes(view.stage)) {
    return [...before, 'sent', ...(view.replyCount > 0 ? (['replied'] as const) : []), view.stage];
  }
  return FUNNEL_LINE.filter(
    (stage) =>
      stage !== 'closed' &&
      (stage !== 'drafted' || view.stage === 'drafted') &&
      (stage !== 'approved' || !view.selfSent),
  );
}

/** Under a step there is room for a day and a month only. The timeline has the year. */
const shortDay = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

/** Where the application stands, as steps across the top. */
function Stepper({ view }: { view: TrackerPitch }) {
  const stages = stagesOf(view);
  const at = stages.indexOf(view.stage);
  const replied = view.timeline.findLast((event) => event.kind === 'reply_received')?.occurredAt;
  const dates: Partial<Record<TrackerStage, Date | null | undefined>> = {
    sent: view.sentAt ?? view.appliedAt ?? (view.selfSent ? new Date(view.selfSent.on) : null),
    replied,
  };
  return (
    <ol className={own.steps} aria-label="Stage">
      {stages.map((stage, index) => {
        const date = index <= at ? dates[stage] : null;
        return (
          <li
            key={stage}
            aria-current={stage === view.stage ? 'step' : undefined}
            data-state={index < at ? 'done' : index === at ? 'now' : 'next'}
          >
            <span className={own.dot} aria-hidden="true">
              {index < at ? <Icon name="check" size="sm" /> : null}
            </span>
            <span
              className={own.stepName}
              data-testid={stage === view.stage ? 'tracker-stage' : undefined}
            >
              {STAGE_LABEL[stage]}
            </span>
            {date ? <span className={own.stepDate}>{shortDay.format(date)}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Something that waits for the candidate, as the list of next steps names it. */
export interface ApplicationStep {
  title: string;
  when: string | null;
  /** Left out when the thing to do is the card right below. */
  action?: { label: string; href: string };
}

interface NextUp {
  icon: IconName;
  title: string;
  text: string;
  action?: { label: string; href: string; isMain: boolean };
  testId?: string;
}

/** Why no reply can be seen right now, with what to do about it. Null: Rolish can see them. */
function blind(view: TrackerPitch, mail: MailStatus): Pick<NextUp, 'text' | 'action'> | null {
  if (mail.state === 'needs_reconnect' || mail.state === 'not_connected') {
    const isLost = mail.state === 'needs_reconnect';
    return {
      text: `Your Gmail is not connected, so Rolish cannot see replies. Check your own inbox, and ${
        isLost ? 'reconnect' : 'connect'
      } Gmail to see new ones here.`,
      action: {
        label: isLost ? 'Reconnect Gmail' : 'Connect Gmail',
        href: RECONNECT_PATH,
        isMain: true,
      },
    };
  }
  if (mail.state === 'off' || view.areRepliesUnseen) {
    return { text: 'Rolish cannot see replies to this one right now. Check your own inbox.' };
  }
  return null;
}

/** What happens next when nothing waits for the candidate, or the pitch has not gone. */
function standing(
  view: TrackerPitch,
  mail: MailStatus,
  hasInterview: boolean,
  hasOffer: boolean,
): NextUp {
  const pitch = `/pitches/${view.pitchId}`;
  const conversation = `/messages/${view.pitchId}`;
  if (ENDED.includes(view.stage)) {
    return {
      icon: 'info',
      title: 'This application has ended',
      text: 'Nothing more goes out for it. What you sent and what came back stays here.',
      action: { label: 'See jobs that fit you', href: '/matches', isMain: false },
    };
  }
  if (view.stage === 'offer') {
    return {
      icon: 'star',
      title: 'You are talking about an offer',
      text: hasOffer
        ? 'The figures are below. Read what is fixed and what is not before you answer.'
        : 'Add it below to see what in it is fixed and what is not.',
    };
  }
  if (view.stage === 'interview') {
    return {
      icon: 'calendar',
      title: 'You are interviewing',
      text: hasInterview
        ? 'Your interviews are below, with how to join each one.'
        : 'Add the time below to keep it here and to prepare for it.',
    };
  }
  if (view.sentAt === null && view.appliedAt) {
    return {
      icon: 'send',
      title: 'You applied through Rolish',
      text: `The hiring team has had this pitch since ${formatDay(view.appliedAt)}. No email went out, so there are no follow-ups or page views to show.`,
      action: { label: 'See what you sent', href: `/apply/${view.pitchId}`, isMain: false },
      testId: 'applied-on-rolish',
    };
  }
  if (view.selfSent) {
    const { on, via } = view.selfSent;
    return view.stage === 'replied'
      ? {
          icon: 'chat',
          title: `${view.companyName} replied to you`,
          text: 'You set this stage yourself. Once a time is agreed, add the interview below.',
        }
      : {
          icon: 'send',
          title: 'You sent this yourself',
          text: `You sent it ${SELF_SENT_TEXT[via]} on ${writeDay(on)}. Rolish did not send it, so it plans no follow-ups and cannot see replies. When you hear back, set the stage above.`,
          testId: 'self-sent',
        };
  }
  if (view.sentAt === null) {
    return view.stage === 'approved'
      ? {
          icon: 'send',
          title: 'Approved, not sent yet',
          text: 'You approved this pitch. Open it and press Send when you are ready.',
          action: { label: 'Open the pitch to send it', href: pitch, isMain: true },
        }
      : {
          icon: 'text',
          title: 'Not sent yet',
          text: 'Review the pitch and approve the exact words. Then you can send it.',
          action: { label: 'Review and approve it', href: pitch, isMain: true },
        };
  }
  const unseen = blind(view, mail);
  if (view.lastWriter === 'you') {
    return {
      icon: 'chat',
      title: `You answered ${view.companyName}`,
      text:
        unseen?.text ??
        'It is their turn. We tell you when they write again. Once a time is agreed, add the interview below.',
      action: unseen?.action ?? {
        label: 'Open the conversation',
        href: conversation,
        isMain: false,
      },
    };
  }
  if (view.lastWriter === 'them') {
    return {
      icon: 'chat',
      title: `${view.companyName} wrote back`,
      text: view.needsAnswer
        ? 'Answer from the conversation. Once a time is agreed, add the interview below.'
        : 'Nothing is waiting for you. Once a time is agreed, add the interview below.',
      action: { label: 'Open the conversation', href: conversation, isMain: view.needsAnswer },
    };
  }
  if (unseen) return { icon: 'alert', title: 'Waiting for a reply', ...unseen };
  const next = view.followUps.find((item) => item.status === 'planned');
  return {
    icon: 'clock',
    title: 'Waiting for a reply',
    text: next
      ? `If nobody answers, a follow-up to ${next.toName ?? next.toEmail} is drafted${
          next.dueAt ? ` on ${formatDay(next.dueAt)}` : ' when it is due'
        }. It goes only if you approve it.`
      : view.channelText
        ? 'We tell you when someone answers. No follow-up is planned, so if it stays quiet, write to them on LinkedIn.'
        : 'Nothing is needed from you. We tell you when someone answers.',
    ...(!next && view.channelText
      ? { action: { label: 'Write on LinkedIn', href: '#channels', isMain: false } }
      : {}),
  };
}

function NextCard({
  view,
  mail,
  step,
  hasInterview,
  hasOffer,
}: {
  view: TrackerPitch;
  mail: MailStatus;
  step: ApplicationStep | null;
  hasInterview: boolean;
  hasOffer: boolean;
}) {
  const next: NextUp = step
    ? {
        icon: 'bell',
        title: step.title,
        text: step.when ?? '',
        action: step.action ? { ...step.action, isMain: true } : undefined,
      }
    : standing(view, mail, hasInterview, hasOffer);
  return (
    <Card data-testid={next.testId ?? 'next-step'}>
      <div className={own.next} data-needs-you={step ? '' : undefined}>
        <span className={own.nextMark} aria-hidden="true">
          <Icon name={next.icon} />
        </span>
        <div className={own.nextWords}>
          <h2>{next.title}</h2>
          {next.text ? <p>{next.text}</p> : null}
        </div>
        {next.action ? (
          <ButtonLink href={next.action.href} variant={next.action.isMain ? 'primary' : 'outline'}>
            {next.action.label}
          </ButtonLink>
        ) : null}
      </div>
      {view.needsAnswer ? (
        <div className={own.nextNote}>
          <ActionButton
            action="dismissAnswer"
            id={view.pitchId}
            variant="ghost"
            testId="dismiss-answer"
          >
            No answer needed
          </ActionButton>
        </div>
      ) : null}
      {view.selfSent && !view.appliedAt && view.stage === 'sent' ? (
        <div className={own.nextNote}>
          <UndoSelfSent pitchId={view.pitchId} />
        </div>
      ) : null}
      {view.first?.isSettled ? (
        <p className={own.nextNote} data-testid="settled">
          {SETTLED_TEXT}
        </p>
      ) : null}
    </Card>
  );
}

const EVENT_ICON: Partial<Record<EventKind, IconName>> = {
  sent: 'send',
  self_sent: 'send',
  self_sent_undone: 'x',
  follow_up_sent: 'send',
  reply_sent: 'send',
  reply_received: 'chat',
  auto_reply_received: 'chat',
  link_viewed: 'eye',
  send_failed: 'alert',
  bounced: 'alert',
  follow_up_planned: 'clock',
  follow_up_drafted: 'text',
  follow_up_approved: 'check',
  follow_up_skipped: 'x',
  follow_ups_cancelled: 'x',
  page_turned_off: 'lock',
  page_turned_on: 'link',
  opened_linkedin: 'external',
  opened_whatsapp: 'external',
};
/** The ones that change where the application stands: they stand out in the list. */
const TURNING_POINTS: EventKind[] = [
  'sent',
  'self_sent',
  'follow_up_sent',
  'reply_received',
  'reply_sent',
];

function Timeline({ view }: { view: TrackerPitch }) {
  return (
    <Card data-testid="timeline">
      <CardHeader title="What has happened" />
      <ol className={own.timeline}>
        {view.timeline.map((event) => (
          <li
            key={event.id}
            data-kind={event.kind}
            data-turning={TURNING_POINTS.includes(event.kind) ? '' : undefined}
          >
            <span className={own.eventMark} aria-hidden="true">
              <Icon name={EVENT_ICON[event.kind] ?? 'info'} size="sm" />
            </span>
            <div>
              <strong>{EVENT_LABEL[event.kind]}</strong>
              {event.detail ? <p className={styles.small}>{event.detail}</p> : null}
            </div>
            <time className={styles.small} dateTime={event.occurredAt.toISOString()}>
              {formatDayTime(event.occurredAt)}
            </time>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function Person({ message, note }: { message: MessageView; note: string }) {
  const name = message.toName ?? message.toEmail;
  return (
    <li>
      <Avatar name={name} />
      <div>
        <strong>{name}</strong>
        <p className={styles.small}>
          {message.recipientType ? `${RECIPIENT_LABEL[message.recipientType]} · ` : ''}
          {note}
        </p>
        {message.toName ? <p className={styles.small}>{message.toEmail}</p> : null}
      </div>
    </li>
  );
}

const followUpNote = (item: MessageView) =>
  item.status === 'sent'
    ? `follow-up ${item.step} sent`
    : item.status === 'skipped' || item.status === 'cancelled'
      ? `follow-up ${item.step} cancelled`
      : `follow-up ${item.step}${item.dueAt ? `, ${formatDay(item.dueAt)}` : ''}`;

function PeopleCard({ view, first }: { view: TrackerPitch; first: MessageView }) {
  return (
    <Card>
      <CardHeader title="Who it went to" />
      <ul className={own.people}>
        <Person message={first} note="first email" />
        {first.ccEmail ? (
          <li>
            <Avatar name={first.ccEmail} />
            <div>
              <strong>{first.ccEmail}</strong>
              <p className={styles.small}>copied on the first email</p>
            </div>
          </li>
        ) : null}
        {view.followUps.map((item) => (
          <Person key={item.id} message={item} note={followUpNote(item)} />
        ))}
      </ul>
      {view.followUps.length === 0 ? (
        <p className={own.railNote}>
          Everyone you chose was on the first email, so no follow-ups are planned.
        </p>
      ) : null}
    </Card>
  );
}

/** What was sent, and the page behind the link in the email. */
function DocumentsCard({ view }: { view: TrackerPitch }) {
  const { page } = view;
  // What of it they sent another way is theirs to know.
  const isKnown = view.sentAt !== null || view.appliedAt !== null;
  return (
    <Card data-testid="pitch-page-card">
      <CardHeader title={isKnown ? 'What you sent' : 'Your pitch'} />
      <ul className={own.links}>
        <li>
          <ButtonLink href={`/pitches/${view.pitchId}`} variant="ghost">
            <Icon name="file" size="sm" />
            Email, case study and resume
          </ButtonLink>
        </li>
        {page?.isEnabled ? (
          <li>
            <ButtonLink
              href={page.url}
              target="_blank"
              rel="noopener noreferrer"
              variant="ghost"
              prefetch={false}
              data-testid="page-link"
            >
              <Icon name="external" size="sm" />
              Case study page
              <span className="visually-hidden"> (opens in a new tab)</span>
            </ButtonLink>
          </li>
        ) : null}
      </ul>
      {page ? (
        <div className={own.page}>
          <p data-testid="page-views">
            {page.viewCount === 0
              ? 'No views yet.'
              : `${plural(page.viewCount, 'view')}${
                  page.lastViewedAt ? `, the latest on ${formatDayTime(page.lastViewedAt)}` : ''
                }.`}
          </p>
          {!page.isEnabled ? (
            <p className={styles.notice} data-testid="page-off">
              <Icon name="info" size="sm" />
              <span>The page is off. Anyone who opens the link sees “not found”.</span>
            </p>
          ) : null}
          <details className={own.about}>
            <summary>About this page and its views</summary>
            <p>
              The link in your email opens it. It shows the case study and, if you included it, your
              voice intro. Nothing else.
            </p>
            <p>
              A view may be an automated scanner, not a person: mail systems often open links to
              check them. We count visits and their times only. We do not record who looked, and we
              do not track whether the email itself was opened.
            </p>
          </details>
          <PageToggle pitchId={view.pitchId} isEnabled={page.isEnabled} />
        </div>
      ) : null}
    </Card>
  );
}

/**
 * One application: where it stands, what happens next, and what has happened. Interviews,
 * offers, preparation, notes and pay belong to other modules and are handed in.
 */
export function TrackerDetail({
  view,
  mail,
  assistantDrafts = {},
  step = null,
  hasInterview = false,
  hasOffer = false,
  children,
  after,
  rail,
  logo,
}: {
  view: TrackerPitch;
  logo?: string | null;
  mail: MailStatus;
  /** Message id to app name, for drafts a connected assistant wrote. */
  assistantDrafts?: Record<number, string>;
  step?: ApplicationStep | null;
  hasInterview?: boolean;
  hasOffer?: boolean;
  /** Cards that come before the follow-ups: interviews and offers there are. */
  children?: ReactNode;
  /** Cards that come after everything else. */
  after?: ReactNode;
  /** More for the right rail, under the people and the documents. */
  rail?: ReactNode;
}) {
  const sent = view.sentAt !== null;
  // Once a hiring team on Rolish has it, they say where it stands.
  const isSelfSent = view.selfSent !== null && view.appliedAt === null;
  const openFollowUps = view.followUps.filter((item) => OPEN.includes(item.status)).length;
  return (
    <Stack>
      <div className={own.headRow}>
        <BackLink href="/tracker" label="Applications" />
        <div className={own.top}>
          <CompanyMark name={view.companyName} size="lg" logo={logo} />
          <PageHeader
            title={view.roleTitle}
            subtitle={view.companyName}
            actions={
              sent ? (
                <ButtonLink href={`/messages/${view.pitchId}`}>
                  Messages
                  {view.replyCount > 0 ? ` (${plural(view.replyCount, 'reply', 'replies')})` : ''}
                </ButtonLink>
              ) : undefined
            }
          />
        </div>
      </div>
      <Card>
        <Stepper view={view} />
        {sent || isSelfSent ? (
          <details className={own.setStage}>
            <summary data-testid="open-stage">Set the stage yourself</summary>
            <p className={styles.small}>
              {isSelfSent
                ? 'You sent this yourself, so you say how it goes on. Interviews and offers you add move it on too.'
                : '“Sent” and “Replied” are set for you, and so are interviews and offers made on Rolish. The rest you set yourself.'}
            </p>
            <StageForm pitchId={view.pitchId} current={view.stage} isSelfSent={isSelfSent} />
          </details>
        ) : null}
      </Card>

      <Frame
        kind="rail"
        right={
          <>
            {sent && view.first ? <PeopleCard view={view} first={view.first} /> : null}
            {sent || view.selfSent ? <DocumentsCard view={view} /> : null}
            {rail}
          </>
        }
      >
        <NextCard
          view={view}
          mail={mail}
          step={step}
          hasInterview={hasInterview}
          hasOffer={hasOffer}
        />

        {children}

        {sent && view.followUps.length > 0 ? (
          <Card data-testid="follow-ups" id="follow-ups" className={styles.anchor}>
            <CardHeader
              title="Follow-ups"
              subtitle="Drafted when due. Each goes only after you approve it and press Send. A reply cancels the ones still waiting."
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
            {openFollowUps > 0 && mail.state !== 'ready' ? (
              <div className={styles.section}>
                <MailNotice mail={mail} returnTo={`/tracker/${view.pitchId}`} />
              </div>
            ) : null}
            {openFollowUps > 0 && view.areRepliesUnseen ? (
              <div className={styles.section}>
                <p className={styles.notice} data-testid="replies-unseen">
                  <Icon name="alert" size="sm" />
                  <span>
                    Rolish has not found an email of this pitch in your mailbox, so it cannot tell
                    whether anyone replied. Follow-ups wait, so that nobody who already answered
                    gets another email. Rolish looks again every few minutes. Check your own inbox:
                    if someone replied, set the stage at the top of this page.
                  </span>
                </p>
              </div>
            ) : null}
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
          </Card>
        ) : null}

        {view.timeline.length > 0 ? <Timeline view={view} /> : null}

        {after}

        {view.channelText ? (
          <Card id="channels" className={own.anchor}>
            <CardHeader
              title="Write on LinkedIn or WhatsApp"
              subtitle="You send these yourself, from your own account. Rolish does not log in to, read or send on either. It only notes that you pressed the button."
            />
            <div className={own.channels}>
              <ChannelButtons pitchId={view.pitchId} text={view.channelText} />
            </div>
          </Card>
        ) : null}
      </Frame>
    </Stack>
  );
}

/** For what was arranged away from Rolish: kept here once the candidate adds it. */
export function AddElsewhere({
  interview,
  offer,
}: {
  /** The button that opens the form. Left out when one is already on the page. */
  interview?: ReactNode;
  offer?: ReactNode;
}) {
  if (!interview && !offer) return null;
  return (
    <Card>
      <CardHeader
        title="Arranged somewhere else?"
        subtitle="Add it to keep everything in one place. Only you see it."
      />
      {interview ? (
        <div className={own.add} data-testid="tracker-interviews">
          <p>An interview by email or phone</p>
          {interview}
        </div>
      ) : null}
      {offer ? (
        <div className={own.add} data-testid="tracker-offers">
          <p>An offer you received</p>
          {offer}
        </div>
      ) : null}
    </Card>
  );
}
