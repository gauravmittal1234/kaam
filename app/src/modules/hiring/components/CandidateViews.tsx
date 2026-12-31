import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  InboxReply,
  InboxThread,
  Wide,
} from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { shownName } from '@/lib/shown-name';
import { sharedText } from '@/lib/shared-facts';
import type { OwnApplication, OwnThread } from '../candidate';
import { formatDayTime, plural, STAGE_TONE } from '../format';
import { STAGE_LABEL, THREAD_ON_HOLD } from '../types';
import {
  CandidateMessageForm,
  NoAnswerNeeded,
  StageSeenMarker,
  ThreadSeenMarker,
} from './HiringControls';
import styles from './hiring.module.css';
import { Thread, type ThreadEvent } from './parts';

/** The candidate's side: what goes to a hiring team, and what comes back from it. */

/** Shown to the candidate before they press Send, when the company's hiring team is on Rolish. */
export function AlsoOnRolishNotice({
  companyName,
  hasVoiceIntro,
}: {
  companyName: string;
  hasVoiceIntro: boolean;
}) {
  return (
    <p className={styles.alsoHere} data-testid="also-on-rolish">
      <Icon name="people" size="sm" />
      <span>
        People at {shownName(companyName)} whose work email is checked also see it on Rolish: your
        name, this email, the case study and the tailored resume
        {hasVoiceIntro ? ', and your voice intro' : ''}. Nothing else about you unless you tick it,
        and never your pay.
      </span>
    </p>
  );
}

/** Being shown the stage is what makes it seen, wherever it is shown. */
function StageSeen({ application }: { application: OwnApplication | undefined }) {
  return application?.unseenStage ? (
    <StageSeenMarker
      applicationId={application.applicationId}
      eventId={application.unseenStage.eventId}
    />
  ) : null;
}

/** On the candidate's tracker page for one pitch: where the application stands with the company. */
export function OwnApplicationCard({
  application,
  isAskedAbove = false,
}: {
  application: OwnApplication;
  /** The next step at the top of the page is their message: a phone does not say it again. */
  isAskedAbove?: boolean;
}) {
  const shared = sharedText(application.shared);
  return (
    <Card data-testid="hiring-application-card" data-application-id={application.applicationId}>
      <StageSeen application={application} />
      <CardHeader
        title="With the hiring team on Rolish"
        subtitle={
          <Wide>
            {shownName(application.companyName)} has this pitch on Rolish. Updates from them appear
            here.
          </Wide>
        }
        actions={
          application.stage ? (
            <Badge tone={STAGE_TONE[application.stage]}>
              <span data-testid="hiring-stage">{STAGE_LABEL[application.stage]}</span>
            </Badge>
          ) : undefined
        }
      />
      <ol className={styles.timeline} data-testid="hiring-timeline">
        {application.timeline.map((event) => (
          <li key={event.id}>
            <span>{event.text}</span>
            {event.teamLine ? <q>{event.teamLine}</q> : null}
            <span className={styles.small}>{formatDayTime(event.occurredAt)}</span>
          </li>
        ))}
      </ol>
      {shared.length > 0 ? (
        <div className={styles.section}>
          <p className={styles.small} data-testid="also-shared">
            You also shared: {shared.join(' · ')}
          </p>
        </div>
      ) : null}
      {application.isOnHold ? (
        <div className={styles.section}>
          <p className={styles.small} data-testid="hiring-on-hold">
            {THREAD_ON_HOLD}
          </p>
        </div>
      ) : null}
      {application.canReply ? (
        <div className={isAskedAbove ? `${styles.section} ${phone.wide}` : styles.section}>
          <div className={styles.row}>
            <ButtonLink href={`/messages/hiring/${application.applicationId}`} size="sm">
              {application.isOnHold
                ? 'Open messages with the hiring team'
                : application.unreadMessages > 0
                  ? `Read ${plural(application.unreadMessages, 'new message')}`
                  : application.needsAnswer
                    ? 'Answer the hiring team'
                    : application.messageCount > 0
                      ? 'Open messages with the hiring team'
                      : 'Write to the hiring team'}
            </ButtonLink>
          </div>
        </div>
      ) : null}
    </Card>
  );
}

/** What the candidate was told, between the messages. Where it stands now is a card. */
function eventsOf({ pitchId, stage, timeline }: OwnApplication): ThreadEvent[] {
  const icon = stage === 'interview' ? 'calendar' : stage === 'offer' ? 'star' : null;
  return timeline.map((event, index) => ({
    id: `e${event.id}`,
    text: `${event.line}.`,
    at: event.occurredAt,
    note: event.teamLine,
    open:
      icon && index === timeline.length - 1
        ? { href: `/tracker/${pitchId}`, label: 'See it', icon }
        : undefined,
  }));
}

export function OwnThreadView({
  thread,
  application,
  logo,
  formerly = '',
}: {
  thread: OwnThread;
  /** The same application as the candidate's list has it: what they have been told so far. */
  application?: OwnApplication;
  logo?: string | null;
  /** ", formerly Harbourline", for a while after the company took another name. */
  formerly?: string;
}) {
  const isOlder = thread.messagesBefore !== undefined;
  const stage = application?.stage;
  const unread = !isOlder && thread.messages.some((message) => message.isUnread);
  return (
    <InboxThread
      backHref="/messages"
      mark={<CompanyMark name={thread.companyName} logo={logo} />}
      title={thread.roleTitle}
      about={`${shownName(thread.companyName)}${shownName(formerly)}, hiring team on Rolish`}
      badge={stage ? <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge> : undefined}
      open={{ href: `/tracker/${thread.pitchId}`, label: 'Application' }}
      startAtEnd={!isOlder}
      reply={
        thread.canReply ? (
          <InboxReply>
            {application?.needsAnswer ? (
              <NoAnswerNeeded applicationId={thread.applicationId} />
            ) : null}
            <CandidateMessageForm applicationId={thread.applicationId} />
          </InboxReply>
        ) : thread.isOnHold ? (
          <InboxReply>
            <p className={`${styles.notice} ${styles.warn}`} data-testid="thread-on-hold">
              <Icon name="alert" size="sm" />
              <span>{THREAD_ON_HOLD}</span>
            </p>
          </InboxReply>
        ) : stage === 'not_moving_forward' ? null : (
          <InboxReply>
            <p className={styles.notice} data-testid="thread-waits">
              <Icon name="info" size="sm" />
              <span>
                What {shownName(thread.companyName)} writes to you arrives here. You can write back
                once they message you, plan an interview or make an offer.
              </span>
            </p>
          </InboxReply>
        )
      }
    >
      <StageSeen application={application} />
      {unread ? <ThreadSeenMarker applicationId={thread.applicationId} side="candidate" /> : null}
      <Thread
        messages={thread.messages}
        events={application ? eventsOf(application) : undefined}
        mine="candidate"
        path={`/messages/hiring/${thread.applicationId}`}
        hasOlder={thread.hasOlder}
        isOlder={isOlder}
      />
    </InboxThread>
  );
}
