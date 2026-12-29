import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  InboxReply,
  InboxThread,
} from '@/components/ui';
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
    <Card data-testid="also-on-rolish">
      <div className={styles.section}>
        <p className={styles.notice}>
          <Icon name="info" size="sm" />
          <span>
            People at {companyName} whose work email is checked use Rolish. When you send this
            pitch, they also see it on Rolish: your name, this email, the case study and the
            tailored resume
            {hasVoiceIntro ? ', and your voice intro' : ''}. They see nothing else about you, and
            never your pay.
          </span>
        </p>
      </div>
    </Card>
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
export function OwnApplicationCard({ application }: { application: OwnApplication }) {
  return (
    <Card data-testid="hiring-application-card" data-application-id={application.applicationId}>
      <StageSeen application={application} />
      <CardHeader
        title="With the hiring team on Rolish"
        subtitle={`${application.companyName} has this pitch on Rolish. Updates from them appear here.`}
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
            <span className={styles.small}>{formatDayTime(event.occurredAt)}</span>
          </li>
        ))}
      </ol>
      {application.isOnHold ? (
        <div className={styles.section}>
          <p className={styles.small} data-testid="hiring-on-hold">
            {THREAD_ON_HOLD}
          </p>
        </div>
      ) : null}
      {application.canReply ? (
        <div className={styles.section}>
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
}: {
  thread: OwnThread;
  /** The same application as the candidate's list has it: what they have been told so far. */
  application?: OwnApplication;
  logo?: string | null;
}) {
  const isOlder = thread.messagesBefore !== undefined;
  const stage = application?.stage;
  const unread = !isOlder && thread.messages.some((message) => message.isUnread);
  return (
    <InboxThread
      backHref="/messages"
      mark={<CompanyMark name={thread.companyName} logo={logo} />}
      title={thread.roleTitle}
      about={`${thread.companyName}, hiring team on Rolish`}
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
                What {thread.companyName} writes to you arrives here. You can write back once they
                message you, plan an interview or make an offer.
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

/** On a candidate's role page, for a role posted on Rolish that takes applications here. */
export function ApplyThroughRolishCard({
  pitchId,
  isDrafted,
  applied,
  canPitch,
  isCompanyReviewed,
  isCompanyOnHold = false,
}: {
  pitchId: number | null;
  /** The pitch has its email, case study and resume. */
  isDrafted: boolean;
  applied: boolean;
  canPitch: boolean;
  /** Until Rolish has reviewed the company, nothing can be applied for here. */
  isCompanyReviewed: boolean;
  isCompanyOnHold?: boolean;
}) {
  return (
    <Card data-testid="apply-rolish-card">
      <CardHeader
        title="Apply through Rolish"
        subtitle={
          isCompanyReviewed || applied
            ? 'This company takes applications here. You approve exactly what they see before anything goes.'
            : undefined
        }
      />
      <div className={styles.section}>
        {applied && pitchId ? (
          <div className={styles.row}>
            <Badge tone="green">Applied</Badge>
            <ButtonLink href={`/tracker/${pitchId}`} size="sm">
              Open application
            </ButtonLink>
          </div>
        ) : !isCompanyReviewed ? (
          <p className={styles.small}>
            {isCompanyOnHold
              ? 'Not open for now: this company is on hold while Rolish checks its details.'
              : 'Not open yet: Rolish has not reviewed this company. When it has, you can apply here.'}
          </p>
        ) : pitchId && isDrafted ? (
          <div className={styles.row}>
            <ButtonLink href={`/apply/${pitchId}`} variant="primary" size="sm">
              Review and apply
            </ButtonLink>
          </div>
        ) : pitchId ? (
          <div className={styles.row}>
            <p className={styles.small}>Your pitch for this role is not drafted yet.</p>
            <ButtonLink href={`/pitches/${pitchId}`} size="sm">
              Open your pitch
            </ButtonLink>
          </div>
        ) : (
          <p className={styles.small}>
            {canPitch
              ? 'Start a pitch for this role first. When it is drafted, you can review it and apply here.'
              : 'Applying needs a pitch for this role. Pitch drafting is not switched on in this build.'}
          </p>
        )}
      </div>
    </Card>
  );
}
