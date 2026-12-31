import { Children, type ReactNode } from 'react';
import {
  Avatar,
  BackLink,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  CompanyMark,
  DrawerButton,
  ExampleTag,
  Icon,
  Popover,
  Stack,
  type IconName,
  Said,
  Short,
  Tucked,
  Wide,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { writeNearDay } from '@/lib/india-time';
import { shownName } from '@/lib/shown-name';
import { SELF_SENT_TEXT } from '@/modules/pitch/types';
import type { EventKind } from '../constants';
import { EVENT_LABEL, formatDay, formatDayTime, plural } from '../format';
import {
  FUNNEL_LINE,
  HEARD_ELSEWHERE,
  isEnded,
  RECONNECT_PATH,
  stageNames,
  type MailStatus,
  type MessageView,
  type TrackerPitch,
  type TrackerStage,
} from '../types';
import { FollowUp } from './FollowUp';
import { ActionButton, ChannelButtons, PageToggle } from './OutreachControls';
import { UndoSelfSent } from './SelfSent';
import { MailNotice, RECIPIENT_LABEL, SETTLED_TEXT } from './parts';
import { StageSteps } from './StageTrack';
import styles from './outreach.module.css';
import own from './application.module.css';

const OPEN = ['planned', 'drafting', 'needs_approval', 'approved', 'failed', 'queued'];

/** The day they said that they heard back somewhere Rolish cannot see. */
const heardElsewhere = (view: TrackerPitch) =>
  view.timeline.find((event) => event.detail === HEARD_ELSEWHERE)?.occurredAt;

/** The stages to show: the usual line, or, once it has ended, what happened and the end. */
function stagesOf(view: TrackerPitch): TrackerStage[] {
  // Approving and sending are one press. It is a step of its own only while it has not gone.
  if (isEnded(view.stage)) {
    const isAnswered =
      view.replyCount > 0 ||
      heardElsewhere(view) ||
      view.team?.shortlistedAt ||
      view.team?.hasWritten;
    return ['sent', ...(isAnswered ? (['replied'] as const) : []), view.stage];
  }
  return FUNNEL_LINE.filter(
    (stage) =>
      stage !== 'closed' &&
      (stage !== 'drafted' || view.stage === 'drafted') &&
      (stage !== 'approved' || view.stage === 'approved'),
  );
}

/** Under a step there is room for a day and a month only. The timeline has the year. */
const shortDay = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Asia/Kolkata',
});

/** Where the application stands, as steps across the top. */
function Stepper({
  view,
  stage,
  openFollowUps,
  kept,
}: {
  view: TrackerPitch;
  stage: TrackerStage;
  openFollowUps: number;
  kept: number;
}) {
  const replied =
    view.timeline.findLast((event) => event.kind === 'reply_received')?.occurredAt ??
    heardElsewhere(view);
  const sent = view.sentAt ?? view.appliedAt ?? (view.selfSent ? new Date(view.selfSent.on) : null);
  // Once a hiring team on Rolish has it, they say where it stands.
  const isSelfSent = view.selfSent !== null && view.appliedAt === null;
  // Their no is the end of it, wherever the email had got to.
  const isRefused = view.team?.stage === 'not_moving_forward' && stage === 'not_a_fit';
  const canSet = (view.sentAt !== null || isSelfSent) && !isRefused;
  const names = stageNames({ ...view, stage });
  const answered =
    names.replied === 'Shortlisted' ? (view.team?.shortlistedAt ?? undefined) : replied;
  return (
    <StageSteps
      pitchId={view.pitchId}
      stages={stagesOf({ ...view, stage })}
      current={stage}
      names={names}
      reached={view.team?.reached}
      dates={{
        ...(sent ? { sent: shortDay.format(sent) } : {}),
        ...(answered ? { replied: shortDay.format(answered) } : {}),
      }}
      canSet={canSet}
      isSelfSent={isSelfSent}
      backTo={view.backTo}
      openFollowUps={openFollowUps}
      kept={kept}
    />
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
  /** What a phone leaves out stands in `Wide`: there the title says it. */
  text: ReactNode;
  action?: { label: string; href: string; isMain: boolean };
  /** Nobody there is known by name: the ways on come from the page, as `ways`. */
  isAlone?: boolean;
  /** The thing to do is to add what was arranged: its form comes from the page, as `adds`. */
  adds?: 'interview' | 'offer';
  /** A time they suggested, when there is one: its form comes from the page as well. */
  isTime?: boolean;
  /** The thing to do is to write to them another way: its button opens the drawer for that. */
  isWriting?: boolean;
  testId?: string;
}

const KEEP_TIME = <Wide> Once a time is agreed, keep it here with Add.</Wide>;

/** Why no reply can be seen right now, with what to do about it. Null: Rolish can see them. */
function blind(view: TrackerPitch, mail: MailStatus): Pick<NextUp, 'text' | 'action'> | null {
  if (mail.state === 'needs_reconnect' || mail.state === 'not_connected') {
    const isLost = mail.state === 'needs_reconnect';
    return {
      text: (
        <>
          Your Gmail is not connected, so Rolish cannot see replies.
          <Wide>
            {' '}
            Check your own inbox, and {isLost ? 'reconnect' : 'connect'} Gmail to see new ones here.
          </Wide>
        </>
      ),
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

/** Whether any later email of the pitch went out and did not come back, or is on its way. */
const hasReached = (view: TrackerPitch) =>
  view.followUps.some(
    (item) => (item.status === 'sent' && !item.hasBounced) || item.status === 'queued',
  );

/** Somebody there by name, whom a message on LinkedIn could go to. A shared inbox is nobody. */
const personOf = (view: TrackerPitch): string | null =>
  [view.first, ...view.followUps].find((message) => message?.toName)?.toName ?? null;

/** Somebody there is talking to them, or it is over: writing to a stranger there is behind them. */
const hasHeard = (view: TrackerPitch): boolean =>
  view.stage !== 'sent' || view.replyCount > 0 || view.team?.hasWritten === true;

/** What happens next when nothing waits for the candidate, or the pitch has not gone. */
function standing(
  view: TrackerPitch,
  mail: MailStatus,
  hasInterview: boolean,
  hasOffer: boolean,
): NextUp {
  const pitch = `/pitches/${view.pitchId}`;
  const conversation = `/messages/${view.pitchId}`;
  const { team } = view;
  if (isEnded(view.stage)) {
    const isRefused = team?.stage === 'not_moving_forward' && view.stage === 'not_a_fit';
    return {
      icon: 'info',
      title: isRefused ? 'The hiring team is not moving forward' : 'This application has ended',
      text: isRefused ? (
        <>
          <Wide>Thank you for the work you put into this one. </Wide>
          Nothing more is needed from you<Wide>, and what you sent stays here</Wide>.
        </>
      ) : (
        <>
          Nothing more goes out for it.
          <Wide> What you sent and what came back stays here.</Wide>
        </>
      ),
      action: { label: 'See jobs that fit you', href: '/matches', isMain: false },
    };
  }
  if (view.stage === 'offer' && team?.stage === 'hired') {
    return {
      icon: 'star',
      title: 'You are marked as hired',
      text: (
        <>
          <Wide>
            The hiring team marked this application as hired. Everything about it stays here.
          </Wide>
        </>
      ),
    };
  }
  if (view.stage === 'offer' && team?.stage === 'offer' && !hasOffer) {
    return {
      icon: 'star',
      title: 'You moved to the offer stage',
      text: (
        <>
          The figures are not on Rolish yet.
          <Wide> When the hiring team adds them, you see them here.</Wide>
        </>
      ),
    };
  }
  if (view.stage === 'interview' && team?.stage === 'interview' && !hasInterview) {
    return {
      icon: 'calendar',
      title: 'You moved to the interview stage',
      text: (
        <>
          <Wide>We tell you when the hiring team suggests times or writes to you. </Wide>If you
          agreed a time another way, add it here.
        </>
      ),
      adds: 'interview',
    };
  }
  if (view.stage === 'offer') {
    return {
      icon: 'star',
      title: 'You are talking about an offer',
      text: hasOffer ? (
        <Wide>The figures are below. Read what is fixed and what is not before you answer.</Wide>
      ) : (
        'Add it to see what in it is fixed and what is not.'
      ),
      ...(hasOffer ? {} : { adds: 'offer' as const }),
    };
  }
  if (view.stage === 'interview') {
    return {
      icon: 'calendar',
      title: 'You are interviewing',
      text: hasInterview ? (
        <Wide>Your interviews are below, with how to join each one.</Wide>
      ) : (
        'Add the time to keep it here and to prepare for it.'
      ),
      ...(hasInterview ? {} : { adds: 'interview' as const }),
    };
  }
  if (view.stage === 'replied' && team?.stage === 'shortlisted' && !view.needsAnswer) {
    return {
      icon: 'star',
      title: 'You are shortlisted',
      text: (
        <>
          Nothing is needed from you now.
          <Wide> We tell you when the hiring team suggests a time or writes to you.</Wide>
        </>
      ),
      action: view.appliedAt
        ? { label: 'See what you sent', href: `/apply/${view.pitchId}`, isMain: false }
        : undefined,
      testId: 'shortlisted',
    };
  }
  if (view.stage === 'replied' && team?.hasWritten && view.lastWriter === null) {
    return {
      icon: 'chat',
      title: `${shownName(view.companyName)} wrote to you`,
      text: (
        <>
          <Wide>
            Your messages with the hiring team are kept on Rolish. Once a time is agreed, it shows
            here.
          </Wide>
        </>
      ),
      action: {
        label: 'Open the conversation',
        href: `/messages/hiring/${team.applicationId}`,
        isMain: false,
      },
    };
  }
  if (view.sentAt === null && view.appliedAt) {
    return {
      icon: 'send',
      title: 'You applied through Rolish',
      text: (
        <>
          <Wide>The hiring team has had this pitch since </Wide>
          <Short>Sent </Short>
          {formatDay(view.appliedAt)}.
          <Wide> No email went out, so there are no follow-ups or page views to show.</Wide>
        </>
      ),
      action: { label: 'See what you sent', href: `/apply/${view.pitchId}`, isMain: false },
      testId: 'applied-on-rolish',
    };
  }
  if (view.selfSent && !view.hasPitch && view.stage === 'sent') {
    return {
      icon: 'text',
      title: `You applied on ${view.applied?.site ?? 'another site'} on ${writeNearDay(view.selfSent.on)}`,
      text: (
        <Wide>
          A case study sent to the person who hires stands out from the applications there. When{' '}
          {view.companyName} answers, press the stage above.
        </Wide>
      ),
      action: {
        label: 'Write a case study',
        href: `/pitches/new?role=${view.roleId}`,
        isMain: true,
      },
      testId: 'applied-elsewhere',
    };
  }
  if (view.selfSent) {
    const { on, via } = view.selfSent;
    return view.stage === 'replied'
      ? {
          icon: 'chat',
          title: `${shownName(view.companyName)} replied to you`,
          text: (
            <>
              <Wide>You set this stage yourself. </Wide>Once a time is agreed, add the interview.
            </>
          ),
          adds: 'interview',
        }
      : {
          icon: 'send',
          title: 'You sent this yourself',
          text: (
            <>
              <Wide>You sent it </Wide>
              <Short>Sent </Short>
              {SELF_SENT_TEXT[via]} on {writeNearDay(on)}. Rolish{' '}
              <Wide>did not send it, so it plans no follow-ups and </Wide>cannot see replies.
              <Wide> When you hear back, press the stage above.</Wide>
            </>
          ),
          testId: 'self-sent',
        };
  }
  if (view.sentAt === null) {
    return view.stage === 'approved'
      ? {
          icon: 'send',
          title: 'Not sent yet',
          text: (
            <>
              <Wide>You approved this pitch, and it has not gone out. Open it to send it.</Wide>
            </>
          ),
          action: { label: 'Open and send it', href: pitch, isMain: true },
        }
      : {
          icon: 'text',
          title: 'Not sent yet',
          text: (
            <>
              <Wide>Read the pitch, change what you like, and send it when you are ready.</Wide>
            </>
          ),
          action: { label: 'Read and send it', href: pitch, isMain: true },
        };
  }
  if (view.stage === 'replied' && view.lastWriter === null) {
    return {
      icon: 'chat',
      title: `You heard back from ${shownName(view.companyName)}`,
      text: (
        <>
          <Wide>You set this yourself, and no follow-up goes out. </Wide>Once a time is agreed, add
          the interview.
        </>
      ),
      adds: 'interview',
      testId: 'heard-elsewhere',
    };
  }
  const unseen = blind(view, mail);
  if (view.lastWriter === 'you') {
    return {
      icon: 'chat',
      title: `You answered ${shownName(view.companyName)}`,
      text: unseen?.text ?? (
        <>
          It is their turn.<Wide> We tell you when they write again.</Wide>
          {KEEP_TIME}
        </>
      ),
      isTime: !unseen,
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
      title: `${shownName(view.companyName)} wrote back`,
      text: view.needsAnswer ? (
        <>
          <Wide>Answer from the conversation.</Wide>
          {KEEP_TIME}
        </>
      ) : (
        <>
          Nothing is waiting for you.
          {KEEP_TIME}
        </>
      ),
      isTime: true,
      action: { label: 'Open the conversation', href: conversation, isMain: view.needsAnswer },
    };
  }
  if (unseen) return { icon: 'alert', title: 'Waiting for a reply', ...unseen };
  const next = view.followUps.find((item) => item.status === 'planned');
  const person = personOf(view);
  if (!next && view.first?.hasBounced && !hasReached(view)) {
    const { toName, toEmail, ccEmail } = view.first;
    return {
      icon: 'alert',
      title: 'Your email came back',
      text: `The address for ${toName ?? toEmail} did not work, and nobody else is known for this pitch.${
        ccEmail ? ` The copy to ${ccEmail} may have arrived.` : ''
      } ${view.channelText && person ? `You can still write to ${person} on LinkedIn.` : ''}`.trim(),
      isWriting: Boolean(view.channelText && person),
      isAlone: !person,
      testId: 'nobody-next',
    };
  }
  return {
    icon: 'clock',
    title: 'Waiting for a reply',
    text: next ? (
      <>
        <Wide>If nobody answers, a</Wide>
        <Short>A</Short> follow-up to {next.toName ?? next.toEmail} is{' '}
        {next.dueAt ? `due on ${formatDay(next.dueAt)}` : 'planned'}. It goes only if you approve
        it.
      </>
    ) : !person ? (
      <>
        Sent<Wide> to {team ? 'the hiring team on Rolish' : 'a shared inbox'}</Wide>
        {view.sentAt ? (
          <>
            <Wide> on</Wide> {shortDay.format(view.sentAt)}
          </>
        ) : null}
        .
      </>
    ) : view.channelText ? (
      <>
        <Wide>We tell you when someone answers. </Wide>No follow-up is planned
        <Wide>, so if it stays quiet, write to {person} on LinkedIn</Wide>.
      </>
    ) : (
      <>
        <Wide>Nothing is needed from you. </Wide>We tell you when someone answers.
      </>
    ),
    isWriting: !next && Boolean(view.channelText && person),
    isAlone: !next && !person,
  };
}

/** The message for LinkedIn or WhatsApp, in a drawer: they send it, from their own account. */
function WriteElsewhere({
  pitchId,
  text,
  isQuiet = false,
  lookFor = null,
}: {
  pitchId: number;
  text: string;
  isQuiet?: boolean;
  /** The company, when nobody there is known: the first thing is to find someone. */
  lookFor?: string | null;
}) {
  return (
    <DrawerButton
      title="Write on LinkedIn or WhatsApp"
      label={
        isQuiet ? (
          <>
            <Said>{lookFor ? 'Get the message' : 'Write on LinkedIn'}</Said>
            <Short>
              <Icon name="next" size="sm" />
            </Short>
          </>
        ) : (
          'Write on LinkedIn'
        )
      }
      variant={isQuiet ? 'quiet' : 'primary'}
      size={isQuiet ? 'sm' : 'md'}
      data-testid="open-channels"
    >
      <div className={own.writing}>
        {lookFor ? (
          <p>
            Look for a recruiter or the hiring manager at {lookFor} on LinkedIn, then paste this
            message.
          </p>
        ) : null}
        <p className={styles.small}>
          You send it from your own account. Rolish only notes that you pressed the button.
        </p>
        <ChannelButtons pitchId={pitchId} text={text} />
      </div>
    </DrawerButton>
  );
}

/** The forms that add what was arranged elsewhere, each with its button. */
type Adds = Partial<Record<'interview' | 'offer', ReactNode>> | undefined;

function NextMove({
  view,
  isYours,
  next,
  ways,
  adds,
  time,
}: {
  view: TrackerPitch;
  isYours: boolean;
  next: NextUp;
  ways: ReactNode;
  adds: Adds;
  time: ReactNode;
}) {
  return (
    <div data-testid={next.testId ?? 'next-step'} className={own.nextBand}>
      <div className={own.next} data-needs-you={isYours ? '' : undefined}>
        <span className={own.nextMark} aria-hidden="true">
          <Icon name={next.icon} />
        </span>
        <div className={own.nextWords}>
          <h2>{next.title}</h2>
          {next.text ? <p>{next.text}</p> : null}
          {next.isTime && time ? <div className={own.nextTime}>{time}</div> : null}
        </div>
        {next.action ? (
          <ButtonLink href={next.action.href} variant={next.action.isMain ? 'primary' : 'outline'}>
            {next.action.label}
          </ButtonLink>
        ) : next.adds && adds?.[next.adds] ? (
          <div className={own.nextAdd}>{adds[next.adds]}</div>
        ) : next.isWriting && view.channelText ? (
          <WriteElsewhere pitchId={view.pitchId} text={view.channelText} />
        ) : next.isAlone && ways ? (
          <div className={own.ways}>{ways}</div>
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
          <UndoSelfSent pitchId={view.pitchId} hasPitch={view.hasPitch} />
        </div>
      ) : null}
      {view.first?.isSettled ? (
        <p className={own.nextNote} data-testid="settled">
          {SETTLED_TEXT}
        </p>
      ) : null}
    </div>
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

/** How much of what happened is in view before "Earlier". */
const RECENT = 6;

const PAST: MessageView['status'][] = ['sent', 'skipped', 'cancelled'];

/** One thing that is on now: what it is, and all there is to do about it. */
export function TimelineItem({
  icon,
  needsYou,
  children,
}: {
  icon: IconName;
  needsYou?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={own.item} data-needs-you={needsYou || undefined}>
      <span className={own.eventMark} aria-hidden="true">
        <Icon name={icon} size="sm" />
      </span>
      <div className={own.content}>{children}</div>
    </li>
  );
}

function Event({ event }: { event: TrackerPitch['timeline'][number] }) {
  return (
    <li
      className={own.event}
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
  );
}

/** The emails that go if nobody answers, each with what it waits for. */
function FollowUps({
  view,
  mail,
  assistantDrafts,
  open,
}: {
  view: TrackerPitch;
  mail: MailStatus;
  assistantDrafts: Record<number, string>;
  open: number;
}) {
  return (
    <section data-testid="follow-ups" id="follow-ups" className={own.anchor}>
      <CardHeader
        title="Follow-ups"
        actions={
          <>
            {open > 0 ? (
              <ActionButton
                action="cancelFollowUps"
                id={view.pitchId}
                variant="ghost"
                confirm="Cancel every follow-up that has not gone out?"
              >
                Cancel all
              </ActionButton>
            ) : null}
            <Popover isIconOnly label="How follow-ups work">
              {view.writer === 'own_ai'
                ? 'Your own AI writes them, from a brief we give you.'
                : 'Drafted when due.'}{' '}
              Each goes only after you approve it and press Send. A reply cancels the ones still
              waiting.
            </Popover>
          </>
        }
      />
      {open > 0 && mail.state !== 'ready' ? (
        <div className={own.within}>
          <MailNotice mail={mail} returnTo={`/tracker/${view.pitchId}`} />
        </div>
      ) : null}
      {open > 0 && view.areRepliesUnseen ? (
        <div className={own.within}>
          <p className={styles.notice} data-testid="replies-unseen">
            <Icon name="alert" size="sm" />
            <span>
              Rolish has not found an email of this pitch in your mailbox, so it cannot tell whether
              anyone replied. Follow-ups wait, so that nobody who already answered gets another
              email. Rolish looks again every few minutes. Check your own inbox: if someone replied,
              set the stage at the top of this page.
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
            isForOwnAi={view.writer === 'own_ai'}
          />
        ))}
      </ul>
    </section>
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

function People({ view, first }: { view: TrackerPitch; first: MessageView }) {
  const again = view.followUps.find((item) => item.again);
  const others = view.followUps.filter((item) => item !== again);
  return (
    <section className={own.part}>
      <h3>Who it went to</h3>
      <ul className={own.people}>
        <Person
          message={first}
          note={again ? `first email, ${followUpNote(again)}` : 'first email'}
        />
        {first.ccEmail ? (
          <li>
            <Avatar name={first.ccEmail} />
            <div>
              <strong>{first.ccEmail}</strong>
              <p className={styles.small}>copied on the first email</p>
            </div>
          </li>
        ) : null}
        {others.map((item) => (
          <Person key={item.id} message={item} note={followUpNote(item)} />
        ))}
      </ul>
      {view.followUps.length === 0 ? (
        <p className={own.railNote}>No follow-ups are planned.</p>
      ) : null}
    </section>
  );
}

/** What was sent, and the page behind the link in the email. */
function Files({ view }: { view: TrackerPitch }) {
  const { page } = view;
  // What of it they sent another way is theirs to know.
  const isKnown = view.sentAt !== null || view.appliedAt !== null;
  return (
    <section data-testid="pitch-page-card" className={own.part}>
      <h3>{isKnown ? 'What you sent' : 'Your pitch'}</h3>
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
    </section>
  );
}

/**
 * One application: where it stands and the next move, then what is on now, then what has
 * happened. People and files are a drawer away. Interviews,
 * offers, preparation, notes and pay belong to other modules and are handed in.
 */
export function TrackerDetail({
  view,
  mail,
  assistantDrafts = {},
  step = null,
  stage = view.stage,
  interviews = 0,
  offers = 0,
  children,
  add,
  adds,
  time,
  aside,
  foot,
  after,
  last,
  ways,
  logo,
  company,
}: {
  view: TrackerPitch;
  /** The name of the company, leading to its page. */
  company?: ReactNode;
  logo?: string | null;
  mail: MailStatus;
  /** Message id to app name, for drafts a connected assistant wrote. */
  assistantDrafts?: Record<number, string>;
  step?: ApplicationStep | null;
  /** Further than the pitch says, when an interview or an offer shows that it is. */
  stage?: TrackerStage;
  /** How many of each are kept with it. */
  interviews?: number;
  offers?: number;
  /** `TimelineItem`s for what is coming: offers, interviews, the hiring team. */
  children?: ReactNode;
  /** The one way to add what happened elsewhere. */
  add?: ReactNode;
  /** The same forms, for the card that asks for one of them. */
  adds?: Adds;
  /** The time their last reply suggests, to keep with one press once it is agreed. */
  time?: ReactNode;
  /** More for the drawer, under the people and the files. */
  aside?: ReactNode;
  /** What can be done while nobody there is known by name. */
  ways?: ReactNode;
  /** The last line of the panel that says where it stands. */
  foot?: ReactNode;
  /** One thing more, under where it stands. */
  after?: ReactNode;
  /** At the end of the page: what is not about this application. */
  last?: ReactNode;
}) {
  const sent = view.sentAt !== null;
  const openFollowUps = view.followUps.filter((item) => OPEN.includes(item.status)).length;
  const needsApproval = view.followUps.some((item) => item.status === 'needs_approval');
  const next: NextUp = step
    ? {
        icon: 'bell',
        title: step.title,
        text: step.when ?? '',
        action: step.action ? { ...step.action, isMain: true } : undefined,
      }
    : standing({ ...view, stage }, mail, interviews > 0, offers > 0);
  const events = [...view.timeline];
  const recent = events.slice(0, RECENT);
  const earlier = events.slice(RECENT);
  const person = personOf(view);
  // Offered once: at the top when it is the next move, and here when something else is.
  const channels =
    view.channelText && !next.isWriting && !hasHeard({ ...view, stage }) ? (
      <TimelineItem icon="external">
        <div className={own.write}>
          <h2>
            {person ? (
              `Write to ${person} yourself`
            ) : (
              <>
                Find the recruiter<Said> on LinkedIn</Said>
              </>
            )}
          </h2>
          <WriteElsewhere
            pitchId={view.pitchId}
            text={view.channelText}
            isQuiet
            lookFor={person ? null : view.companyName}
          />
        </div>
      </TimelineItem>
    ) : null;
  const followUps =
    sent && view.followUps.length > 0 ? (
      <FollowUps view={view} mail={mail} assistantDrafts={assistantDrafts} open={openFollowUps} />
    ) : null;
  // Sent, skipped or cancelled, every one: they are part of what has happened.
  const isPast = view.followUps.every((item) => PAST.includes(item.status) && !item.isInDoubt);
  const hasNow =
    Children.toArray(children).length > 0 || (followUps !== null && !isPast) || channels;
  // The drawer is called what is in it: "People, files and pay", or only "Pay".
  const inDrawer = [
    sent && view.first ? 'people' : null,
    sent || (view.selfSent && view.hasPitch) ? 'files' : null,
    aside ? 'pay' : null,
  ].filter((part) => part !== null);
  const drawerName = inDrawer
    .join(', ')
    .replace(/, (?=[^,]*$)/, ' and ')
    .replace(/^./, (letter) => letter.toUpperCase());
  return (
    <Stack className={phone.sections}>
      <div className={own.headRow} data-edge>
        <BackLink href="/tracker" label="Applications" />
        <div className={own.top}>
          <CompanyMark name={view.companyName} size="lg" logo={logo} />
          <div className={own.titles}>
            <h1>{view.roleTitle}</h1>
            <p>
              {company ?? shownName(view.companyName)} <ExampleTag of={view.companyName} />
              {view.isDirect ? ' · No posted job' : ''}
            </p>
          </div>
          <div className={own.actions}>
            <Tucked label="More about this application">
              {inDrawer.length > 0 ? (
                <DrawerButton
                  title={drawerName}
                  label={
                    <>
                      <Icon
                        name={
                          inDrawer[0] === 'pay'
                            ? 'rupee'
                            : inDrawer[0] === 'files'
                              ? 'file'
                              : 'people'
                        }
                        size="sm"
                      />
                      {drawerName}
                    </>
                  }
                >
                  <div className={own.parts}>
                    {sent && view.first ? <People view={view} first={view.first} /> : null}
                    {sent || (view.selfSent && view.hasPitch) ? <Files view={view} /> : null}
                    {aside}
                  </div>
                </DrawerButton>
              ) : null}
              {sent ? (
                <ButtonLink href={`/messages/${view.pitchId}`}>
                  <Icon name="chat" size="sm" />
                  Messages
                  {/* A number here reads as something new. */}
                  {view.needsAnswer ? (
                    <span className="visually-hidden">, one to answer</span>
                  ) : null}
                </ButtonLink>
              ) : null}
              {add}
            </Tucked>
          </div>
        </div>
      </div>
      <section
        className={own.hero}
        data-edge
        aria-label="Where it stands"
        data-needs-you={step ? '' : undefined}
      >
        <Stepper
          view={view}
          stage={stage}
          openFollowUps={openFollowUps}
          kept={interviews + offers}
        />
        <NextMove
          ways={ways}
          adds={adds}
          time={time}
          view={{ ...view, stage }}
          isYours={step !== null}
          next={next}
        />
        {foot}
      </section>
      {after}
      {hasNow ? (
        <Card data-edge data-testid="now-and-next">
          <div className={phone.wide}>
            <CardHeader title="Now and next" />
          </div>
          <ul className={`${own.timeline} ${own.now}`}>
            {children}
            {followUps && !isPast ? (
              <TimelineItem icon="clock" needsYou={needsApproval}>
                {followUps}
              </TimelineItem>
            ) : null}
            {channels}
          </ul>
        </Card>
      ) : null}
      <Card
        data-edge
        data-testid="timeline"
        // With nothing in it a phone leaves it out.
        className={events.length === 0 && !(followUps && isPast) ? phone.wide : undefined}
      >
        <CardHeader title="Timeline" />
        {events.length === 0 ? (
          <CardBody>
            <p className={styles.small}>
              Nothing yet. What you send, and what comes back, is kept here.
            </p>
          </CardBody>
        ) : null}
        <ol className={own.timeline} hidden={events.length === 0}>
          {recent.map((event) => (
            <Event key={event.id} event={event} />
          ))}
        </ol>
        {followUps && isPast ? (
          <details className={own.earlier}>
            <summary>{plural(view.followUps.length, 'follow-up')}</summary>
            <div className={own.past}>
              <div className={own.content}>{followUps}</div>
            </div>
          </details>
        ) : null}
        {earlier.length > 0 ? (
          <details className={own.earlier}>
            <summary>{plural(earlier.length, 'earlier event')}</summary>
            <ol className={own.timeline}>
              {earlier.map((event) => (
                <Event key={event.id} event={event} />
              ))}
            </ol>
          </details>
        ) : null}
        {recent.length === 0 && !children && view.followUps.length === 0 ? (
          <p className={own.nothing}>Nothing has happened yet. It starts when the pitch goes.</p>
        ) : null}
      </Card>
      {last}
    </Stack>
  );
}

/** For what was arranged away from Rolish: kept here once the candidate adds it. */
export function AddElsewhere({ children }: { children: ReactNode }) {
  return (
    <>
      <p className={own.addNote}>Arranged somewhere else? Only you see what you add.</p>
      {children}
    </>
  );
}
