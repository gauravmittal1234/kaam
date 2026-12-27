import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  Avatar,
  BackLink,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  DotLine,
  EmptyState,
  Frame,
  Icon,
  Inbox,
  InboxList,
  InboxReply,
  InboxRow,
  InboxThread,
  PageHeader,
  Stack,
  type IconName,
} from '@/components/ui';
import type { ApplicationDetail } from '../applications';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import { formatDay, formatDayTime, plural, SOURCE_TEXT, STAGE_TONE } from '../format';
import type { Applicant, ApplicantList, Conversation, Need } from '../inbox';
import { nextMove, type NextMove } from '../next-move';
import { backedClaims, headlineOf, ideaOf, openingOf } from '../sent-text';
import { APPLICANTS_SHOWN, STAGE_LABEL } from '../types';
import styles from './company.module.css';
import { Documents, type SentDocument } from './Documents';
import {
  HiringMessageForm,
  MoveButton,
  NoteForm,
  RoleFilter,
  StageMover,
  ThreadSeenMarker,
} from './HiringControls';
import { OnlyNewest, Pages, Thread } from './parts';

// --- what waits, in words -----------------------------------------------------------

/** Each thing that waits: what happened, what the button says, and where it leads. */
export const NEED: Record<
  Need['kind'],
  { title: string; action: string; icon: IconName; href: (applicationId: number) => string }
> = {
  times_asked: {
    title: 'Asked for other interview times',
    action: 'Offer times',
    icon: 'calendar',
    href: (id) => `/hiring/applications/${id}#interviews`,
  },
  offer_accepted: {
    title: 'Accepted your offer',
    action: 'Open offer',
    icon: 'check',
    href: (id) => `/hiring/applications/${id}#offer`,
  },
  offer_declined: {
    title: 'Declined your offer',
    action: 'Open offer',
    icon: 'x',
    href: (id) => `/hiring/applications/${id}#offer`,
  },
  unanswered_message: {
    title: 'Message to answer',
    action: 'Reply',
    icon: 'chat',
    href: (id) => `/hiring/messages?application=${id}`,
  },
  interview_over: {
    title: 'Interview is over',
    action: 'Decide',
    icon: 'calendar',
    href: (id) => `/hiring/applications/${id}`,
  },
  offer_to_make: {
    title: 'No offer with them yet',
    action: 'Make an offer',
    icon: 'file',
    href: (id) => `/hiring/applications/${id}#offer`,
  },
  interview_to_plan: {
    title: 'No interview planned',
    action: 'Plan interview',
    icon: 'calendar',
    href: (id) => `/hiring/applications/${id}#interviews`,
  },
  new_application: {
    title: 'New application',
    action: 'Review',
    icon: 'user',
    href: (id) => `/hiring/applications/${id}`,
  },
};

/** A moment in words. It never breaks across lines. */
export function When({ at, text }: { at: Date; text: string }) {
  return (
    <time className={styles.nowrap} dateTime={at.toISOString()}>
      {text}
    </time>
  );
}

/** What they say they do, as their resume writes it: often a title and a city, a dot between. */
const Headline = ({ text, className }: { text: string; className?: string }) => (
  <DotLine className={className} items={text.split(' · ')} />
);

// --- everyone who applied ----------------------------------------------------------------

export function ApplicantRow({
  applicant,
  testId = 'applicant-row',
  withRole = true,
}: {
  applicant: Applicant;
  testId?: string;
  /** Off on that role's own page. */
  withRole?: boolean;
}) {
  const [need] = applicant.needs;
  return (
    <li data-testid={testId} data-stage={applicant.stage}>
      <Avatar name={applicant.candidateName} />
      <div className={styles.rowMain}>
        <h3>
          <Link href={`/hiring/applications/${applicant.applicationId}`}>
            {applicant.candidateName}
          </Link>
        </h3>
        <p className={styles.rowIdea} data-testid="applicant-idea">
          {applicant.idea}
        </p>
        {withRole ? (
          <p className={styles.quiet}>For {applicant.roleTitle}</p>
        ) : applicant.headline ? (
          <Headline text={applicant.headline} className={`${styles.quiet} ${styles.headlineRow}`} />
        ) : null}
      </div>
      <div className={styles.rowState}>
        <Badge tone={STAGE_TONE[applicant.stage]}>{STAGE_LABEL[applicant.stage]}</Badge>
        {need && need.kind !== 'new_application' ? (
          <p className={styles.waits}>{NEED[need.kind].title}</p>
        ) : null}
        <DotLine
          className={styles.quiet}
          items={[
            ...(withRole ? [] : [SOURCE_TEXT[applicant.source]]),
            <When key="day" at={applicant.receivedAt} text={formatDay(applicant.receivedAt)} />,
          ]}
        />
      </div>
      <div className={styles.rowAction}>
        {need ? (
          <ButtonLink href={NEED[need.kind].href(applicant.applicationId)} size="sm">
            {NEED[need.kind].action}
            <span className="visually-hidden">: {applicant.candidateName}</span>
          </ButtonLink>
        ) : null}
      </div>
    </li>
  );
}

const applicantsHref = (filter: { roleId: number | null; stage: ApplicationStage | null }) => {
  const query = new URLSearchParams();
  if (filter.roleId) query.set('role', String(filter.roleId));
  if (filter.stage) query.set('stage', filter.stage);
  return query.size > 0 ? `/hiring/applicants?${query}` : '/hiring/applicants';
};

export function ApplicantsView({
  list,
  roleId,
  stage,
  isReviewed,
  aside,
}: {
  list: ApplicantList;
  roleId: number | null;
  stage: ApplicationStage | null;
  isReviewed: boolean;
  /** Cards for the side from other modules: coming interviews. */
  aside?: ReactNode;
}) {
  const waiting = list.items.filter(
    // Messages have a count of their own, on Messages.
    (item) => item.needs.some((need) => need.kind !== 'unanswered_message'),
  ).length;
  const stages = APPLICATION_STAGES.filter((item) => list.counts[item] > 0 || item === stage);
  const isFiltered = roleId !== null || stage !== null;
  const everyone = list.roles.reduce((sum, role) => sum + role.total, 0);
  const page = (
    <>
      <PageHeader
        title="Applicants"
        subtitle={
          list.roles.length > 0 && waiting > 0
            ? `${plural(waiting, 'application')} here ${waiting === 1 ? 'needs' : 'need'} something from you.`
            : undefined
        }
        actions={
          list.roles.length > 1 || roleId !== null ? (
            <div className={styles.narrowOnly}>
              <RoleFilter roles={list.roles} roleId={roleId} stage={stage} />
            </div>
          ) : undefined
        }
      />
      <Card>
        {list.roles.length === 0 && !isFiltered ? (
          <EmptyState
            art="hiring"
            icon="people"
            title="Nobody has applied yet"
            tall
            action={
              <ButtonLink href="/hiring/roles" variant="primary">
                See your roles
              </ButtonLink>
            }
          >
            {isReviewed
              ? 'When a candidate pitches or applies for one of your roles, they appear here with exactly what they chose to send.'
              : 'Applications start once Rolish has reviewed your company. Your roles can already be seen by candidates.'}
          </EmptyState>
        ) : (
          <>
            <nav className={styles.stageTabs} aria-label="Stage" data-testid="stage-tabs">
              <Link
                href={applicantsHref({ roleId, stage: null })}
                aria-current={stage === null ? 'page' : undefined}
              >
                All<span>{list.total.toLocaleString('en-IN')}</span>
              </Link>
              {stages.map((item) => (
                <Link
                  key={item}
                  href={applicantsHref({ roleId, stage: item })}
                  aria-current={stage === item ? 'page' : undefined}
                >
                  {STAGE_LABEL[item]}
                  <span>{list.counts[item].toLocaleString('en-IN')}</span>
                </Link>
              ))}
            </nav>
            <h2 className="visually-hidden">
              {stage ? STAGE_LABEL[stage] : 'Everyone who applied'}
            </h2>
            {list.items.length === 0 ? (
              <EmptyState
                icon="people"
                title="Nobody here right now"
                headingLevel={3}
                action={<ButtonLink href="/hiring/applicants">Show everyone</ButtonLink>}
              >
                {stage
                  ? `Nobody is at “${STAGE_LABEL[stage]}”${roleId ? ' for this role' : ''}.`
                  : 'Nobody has applied for this role.'}
              </EmptyState>
            ) : (
              <ul className={`${styles.rows} ${styles.rowsNarrow}`} data-testid="applicants-list">
                {list.items.map((applicant) => (
                  <ApplicantRow key={applicant.applicationId} applicant={applicant} />
                ))}
              </ul>
            )}
            <OnlyNewest count={list.items.length} limit={APPLICANTS_SHOWN} what="applicants" />
          </>
        )}
      </Card>
    </>
  );
  if (list.roles.length === 0) return <Stack>{page}</Stack>;
  return (
    <Frame
      kind="rail"
      right={
        <>
          <Card className={styles.wideOnly} data-testid="roles-beside">
            <CardHeader title="By role" />
            <nav className={styles.facets} aria-label="Role">
              <Link
                href={applicantsHref({ roleId: null, stage })}
                aria-current={roleId === null ? 'page' : undefined}
              >
                <span>All roles</span>
                <b>{everyone.toLocaleString('en-IN')}</b>
              </Link>
              {list.roles.map((role) => (
                <Link
                  key={role.roleId}
                  href={applicantsHref({ roleId: role.roleId, stage })}
                  aria-current={roleId === role.roleId ? 'page' : undefined}
                >
                  <span>
                    {role.title}
                    {role.isOpen ? null : <small>Closed role</small>}
                  </span>
                  <b>{role.total.toLocaleString('en-IN')}</b>
                </Link>
              ))}
            </nav>
          </Card>
          {aside}
        </>
      }
    >
      {page}
    </Frame>
  );
}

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
                mark={<Avatar name={item.candidateName} />}
                name={item.candidateName}
                about={item.roleTitle}
                at={item.lastAt}
                day={formatDay(item.lastAt)}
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
        <Card>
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
        </Card>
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
      <InboxReply>
        <HiringMessageForm applicationId={applicationId} isMain />
      </InboxReply>
    </InboxThread>
  );
}

// --- one applicant ------------------------------------------------------------------------------

export function ApplicationView({
  application,
  interviews,
  offers,
}: {
  application: ApplicationDetail;
  /** Cards for this application from other modules. */
  interviews: ReactNode;
  offers: ReactNode;
}) {
  const { applicationId, candidateName, stage, messages } = application;
  const path = `/hiring/applications/${applicationId}`;
  const isOlder = application.paged.messagesBefore !== undefined;
  // Only the newest page marks the thread as read: an older one does not show what is new.
  const unread = !isOlder && messages.some((message) => message.isUnread);
  const move = nextMove(application.state);
  const headline = headlineOf(application.resumeBody, candidateName);
  const documents: SentDocument[] = [
    {
      key: 'case',
      label: 'Case study',
      title: application.caseStudyTitle,
      body: application.caseStudyBody,
      kind: 'report',
      // The page already leads with it.
      isTitleSaid: true,
    },
    {
      key: 'email',
      label: 'Pitch email',
      title: application.emailSubject,
      body: application.emailBody,
      kind: 'letter',
    },
    { key: 'resume', label: 'Resume', title: null, body: application.resumeBody, kind: 'resume' },
  ];
  const page = (
    <Stack>
      {unread ? <ThreadSeenMarker applicationId={applicationId} side="hiring" /> : null}
      <header className={styles.who}>
        <BackLink href={`/hiring/roles/${application.roleId}`} label={application.roleTitle} />
        <div>
          <Avatar name={candidateName} size="xl" />
          <div>
            <h1 data-testid="candidate-name">{candidateName}</h1>
            {headline ? <Headline text={headline} className={styles.headline} /> : null}
            <DotLine
              className={styles.quiet}
              items={[
                SOURCE_TEXT[application.source],
                <When
                  key="day"
                  at={application.receivedAt}
                  text={formatDayTime(application.receivedAt)}
                />,
                application.roleIsOpen ? null : 'This role is closed',
              ]}
            />
          </div>
        </div>
      </header>
      <div className={styles.applicant}>
        <div className={styles.column}>
          <WhyTheyFit application={application} />
          <Card data-testid="application-content" id="sent" className={styles.sentCard}>
            <CardHeader
              title="What they sent"
              subtitle="Everything they chose to share. Rolish shows you nothing else about them."
            />
            {application.hasVoiceIntro ? (
              <div className={styles.voice}>
                <h3>Voice intro</h3>
                <audio
                  controls
                  preload="none"
                  aria-label={`Voice intro from ${candidateName}`}
                  src={`/api/hiring/applications/${applicationId}/voice`}
                />
              </div>
            ) : null}
            <Documents documents={documents} />
          </Card>
          <Card data-testid="messages-card" id="messages" className={styles.anchor}>
            <CardHeader title="Messages" />
            {messages.length > 0 || isOlder ? (
              <Thread
                messages={messages}
                mine="hiring"
                path={path}
                hasOlder={application.hasOlderMessages}
                isOlder={isOlder}
              />
            ) : null}
            <div className={styles.reply}>
              <HiringMessageForm applicationId={applicationId} />
            </div>
          </Card>
        </div>
        <div className={styles.column}>
          <Card className={styles.stageCard}>
            <CardBody>
              <div className={styles.stageNow}>
                <h2>Stage</h2>
                <Badge tone={STAGE_TONE[stage]}>
                  <span data-testid="application-stage">{STAGE_LABEL[stage]}</span>
                </Badge>
              </div>
              <div className={styles.move} data-yours={move.isYours || undefined}>
                <p data-testid="next-move">{move.text}</p>
                {move.action ? (
                  <div className={styles.wideOnly}>
                    <MainAction
                      applicationId={applicationId}
                      action={move.action}
                      isBeside={application.state.interview === 'times_asked'}
                    />
                  </div>
                ) : null}
              </div>
              <details className={styles.fold}>
                <summary>
                  Change stage
                  <Icon name="down" size="sm" />
                </summary>
                <StageMover applicationId={applicationId} current={stage} />
              </details>
            </CardBody>
          </Card>
          <div id="interviews" className={`${styles.anchor} ${styles.afterStage}`}>
            {interviews}
          </div>
          <div id="offer" className={`${styles.anchor} ${styles.afterStage}`}>
            {offers}
          </div>
          <Card data-testid="notes-card">
            <CardHeader title="Private notes" />
            <CardBody className={styles.notes}>
              <Pages
                what="notes"
                path={path}
                param="notesBefore"
                first={application.notes[0]?.id}
                hasOlder={application.hasOlderNotes}
                isOlder={application.paged.notesBefore !== undefined}
              />
              {application.notes.length > 0 ? (
                <ul>
                  {application.notes.map((note) => (
                    <li key={note.id} data-testid="note">
                      <p>{note.body}</p>
                      <span>
                        {note.isYours ? 'You' : note.authorName} · {formatDayTime(note.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <NoteForm applicationId={applicationId} />
            </CardBody>
          </Card>
        </div>
      </div>
    </Stack>
  );
  return (
    <div>
      {page}
      {move.action ? (
        <div className={styles.actBar} data-testid="action-bar">
          <Badge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Badge>
          <div>
            <MainAction applicationId={applicationId} action={move.action} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The next thing to do as one button: a stage to move to, or the way to its card. */
function MainAction({
  applicationId,
  action,
  isBeside,
}: {
  applicationId: number;
  action: NonNullable<NextMove['action']>;
  /** On a wide screen the interview card, in view, has the solid button. */
  isBeside?: boolean;
}) {
  if ('stage' in action) {
    return <MoveButton applicationId={applicationId} to={action.stage} label={action.label} />;
  }
  return (
    <a className={styles.jump} href={action.href} data-beside={isBeside || undefined}>
      {action.label}
      <Icon name="down" size="sm" />
    </a>
  );
}

/**
 * Their idea first, with the sentence their case study opens with, then what they say about themselves. The line of their resume that says
 * the same is behind each one. Quotes only: nothing here is written by Rolish.
 */
function WhyTheyFit({ application }: { application: ApplicationDetail }) {
  const claims = backedClaims(application);
  const opening = openingOf(application.caseStudyBody);
  return (
    <Card data-testid="why-they-fit" className={styles.claimsCard}>
      <CardHeader title="Why they fit, in their words" />
      <div className={styles.idea}>
        <h3 data-testid="their-idea">{ideaOf(application)}</h3>
        {opening ? <p>{opening}</p> : null}
        <a href="#sent">Read everything they sent</a>
      </div>
      {claims.length === 0 ? null : (
        <>
          <p className={styles.claimsNote}>
            What they say about themselves. Open a line to see where their resume says it too. The
            facts have not been checked with anyone.
          </p>
          <ul className={styles.claims}>
            {claims.map(({ claim, evidence, where }) => (
              <li key={evidence}>
                <details>
                  <summary>
                    <span>{claim}</span>
                    <Icon name="down" size="sm" />
                  </summary>
                  <p>Resume: “{evidence}”</p>
                  {where ? <p className={styles.quiet}>{where}</p> : null}
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
