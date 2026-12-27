import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  EmptyState,
  Icon,
  InboxAbout,
  InboxReply,
  InboxThread,
} from '@/components/ui';
import type { OwnApplication, OwnThread } from '../candidate';
import { formatDayTime, plural, STAGE_TONE } from '../format';
import { STAGE_LABEL, THREAD_ON_HOLD } from '../types';
import { CandidateMessageForm, NoAnswerNeeded, ThreadSeenMarker } from './HiringControls';
import styles from './hiring.module.css';
import { Thread } from './parts';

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

/** On the candidate's tracker page for one pitch: where the application stands with the company. */
export function OwnApplicationCard({ application }: { application: OwnApplication }) {
  return (
    <Card data-testid="hiring-application-card" data-application-id={application.applicationId}>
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

export function OwnThreadView({
  thread,
  needsAnswer,
  logo,
}: {
  thread: OwnThread;
  /** The team wrote last and waits for the candidate. */
  needsAnswer: boolean;
  logo?: string | null;
}) {
  const isOlder = thread.messagesBefore !== undefined;
  const unread = !isOlder && thread.messages.some((message) => message.isUnread);
  return (
    <InboxThread
      backHref="/messages"
      mark={<CompanyMark name={thread.companyName} logo={logo} />}
      title={thread.roleTitle}
      about={`${thread.companyName}, hiring team on Rolish`}
      action={
        <div className={styles.besideAbout}>
          <ButtonLink href={`/tracker/${thread.pitchId}`} size="sm" variant="ghost">
            Application<span className="visually-hidden">: {thread.roleTitle}</span>
          </ButtonLink>
        </div>
      }
      startAtEnd={!isOlder}
      reply={
        thread.canReply ? (
          <InboxReply>
            {needsAnswer ? <NoAnswerNeeded applicationId={thread.applicationId} /> : null}
            <CandidateMessageForm applicationId={thread.applicationId} />
          </InboxReply>
        ) : thread.isOnHold ? (
          <InboxReply>
            <p className={`${styles.notice} ${styles.warn}`} data-testid="thread-on-hold">
              <Icon name="alert" size="sm" />
              <span>{THREAD_ON_HOLD}</span>
            </p>
          </InboxReply>
        ) : null
      }
    >
      {unread ? <ThreadSeenMarker applicationId={thread.applicationId} side="candidate" /> : null}
      {thread.messages.length === 0 && !isOlder ? (
        <EmptyState art="messages" title="No messages yet">
          When the hiring team writes to you, it appears here and you can reply.
        </EmptyState>
      ) : (
        <Thread
          messages={thread.messages}
          mine="candidate"
          path={`/messages/hiring/${thread.applicationId}`}
          hasOlder={thread.hasOlder}
          isOlder={isOlder}
        />
      )}
    </InboxThread>
  );
}

/** What the open thread is about, beside it on a wide screen. */
export function OwnThreadAbout({
  thread,
  stage,
  logo,
}: {
  thread: OwnThread;
  stage: OwnApplication['stage'];
  logo?: string | null;
}) {
  return (
    <InboxAbout
      mark={<CompanyMark name={thread.companyName} logo={logo} size="xl" />}
      title={thread.roleTitle}
      about={thread.companyName}
      facts={stage ? [{ label: 'Stage', value: STAGE_LABEL[stage] }] : undefined}
    >
      <ButtonLink href={`/tracker/${thread.pitchId}`} block>
        Open application
      </ButtonLink>
    </InboxAbout>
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
              Open in the tracker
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
