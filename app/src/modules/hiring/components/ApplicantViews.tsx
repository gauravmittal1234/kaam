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
import { formatDay, formatDayTime, SOURCE_TEXT, STAGE_TONE } from '../format';
import type { Applicant, Conversation } from '../inbox';
import { nextMove, type NextMove } from '../next-move';
import { backedClaims, headlineOf, ideaOf, openingOf } from '../sent-text';
import { STAGE_LABEL } from '../types';
import styles from './company.module.css';
import { Documents, type SentDocument } from './Documents';
import {
  HiringMessageForm,
  MoveButton,
  NoteForm,
  StageMover,
  ThreadSeenMarker,
} from './HiringControls';
import { NEED } from './needs';
import { Pages, Thread } from './parts';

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
        )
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
      startAtEnd={!isOlder}
      reply={
        <InboxReply>
          <HiringMessageForm applicationId={applicationId} />
        </InboxReply>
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
