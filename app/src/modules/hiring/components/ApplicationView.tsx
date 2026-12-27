import type { ReactNode } from 'react';
import {
  ActionBar,
  Avatar,
  BackLink,
  Badge,
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  DotLine,
  Icon,
  Stack,
} from '@/components/ui';
import type { ApplicationDetail } from '../applications';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import { formatDayTime, SOURCE_TEXT, STAGE_TONE } from '../format';
import { nextMove, type NextMove } from '../next-move';
import { backedClaims, headlineOf, ideaOf } from '../sent-text';
import { CLOSED_STAGES, STAGE_LABEL } from '../types';
import styles from './application.module.css';
import { Documents, type SentDocument } from './Documents';
import {
  HiringMessageForm,
  MoveButton,
  NoteForm,
  PassButton,
  StageMover,
  ThreadSeenMarker,
} from './HiringControls';
import { Pages, Thread } from './parts';

const PATH: ApplicationStage[] = APPLICATION_STAGES.filter(
  (stage) => stage !== 'not_moving_forward',
);

/**
 * One application, as a page to read: who wrote, their idea and the case study behind it. What
 * the team does with it stands beside: interviews, the offer, private notes.
 */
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
  const { applicationId, candidateName, stage, messages, notes, paged } = application;
  const path = `/hiring/applications/${applicationId}`;
  const isOlder = paged.messagesBefore !== undefined;
  // Only the newest page marks the thread as read: an older one does not show what is new.
  const isUnread = !isOlder && messages.some((message) => message.isUnread);
  const move = nextMove(application.state);
  const headline = headlineOf(application.resumeBody, candidateName);
  const isClosed = CLOSED_STAGES.includes(stage);
  const isReply = move.action && 'href' in move.action && move.action.href === '#messages';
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
  const decide = (
    <>
      {move.action ? (
        <div className={styles.main}>
          <MainAction applicationId={applicationId} action={move.action} />
        </div>
      ) : null}
      {isReply ? null : (
        <ButtonLink href="#messages" variant={move.action ? 'quiet' : 'primary'}>
          Message
        </ButtonLink>
      )}
      {isClosed ? null : <PassButton applicationId={applicationId} candidateName={candidateName} />}
    </>
  );
  return (
    <Stack>
      {isUnread ? <ThreadSeenMarker applicationId={applicationId} side="hiring" /> : null}
      <BackLink href={`/hiring/roles/${application.roleId}`} label={application.roleTitle} />
      <header className={styles.top}>
        <div className={styles.who}>
          <Avatar name={candidateName} size="xl" />
          <div>
            <h1 data-testid="candidate-name">{candidateName}</h1>
            {headline ? (
              <DotLine className={styles.headline} items={headline.split(' · ')} />
            ) : null}
            <DotLine
              className={styles.quiet}
              items={[
                SOURCE_TEXT[application.source],
                <time key="day" dateTime={application.receivedAt.toISOString()}>
                  {formatDayTime(application.receivedAt)}
                </time>,
                application.roleIsOpen ? null : 'This role is closed',
              ]}
            />
          </div>
          <div className={styles.decide}>{decide}</div>
        </div>
        <div className={styles.stage}>
          <StagePath stage={stage} />
          <Badge tone={STAGE_TONE[stage]}>
            <span data-testid="application-stage">{STAGE_LABEL[stage]}</span>
          </Badge>
          <p data-testid="next-move" data-yours={move.isYours || undefined}>
            {move.text}
          </p>
          <StageMover applicationId={applicationId} candidateName={candidateName} current={stage} />
        </div>
      </header>
      <div className={styles.page}>
        <div className={styles.column}>
          <Card data-testid="application-content" id="sent" className={styles.anchor}>
            <div className={styles.idea}>
              <p>Their idea for you</p>
              <h2 data-testid="their-idea">{ideaOf(application)}</h2>
              {application.hasVoiceIntro ? (
                <div className={styles.voice}>
                  <h3>
                    <Icon name="mic" size="sm" />
                    Voice intro
                  </h3>
                  <audio
                    controls
                    preload="none"
                    aria-label={`Voice intro from ${candidateName}`}
                    src={`/api/hiring/applications/${applicationId}/voice`}
                  />
                </div>
              ) : null}
            </div>
            <Documents documents={documents} />
            <p className={styles.all}>
              This is everything they chose to share. Rolish shows you nothing else about them.
            </p>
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
          <Backed application={application} />
          <div id="interviews" className={styles.anchor}>
            {interviews}
          </div>
          <div id="offer" className={styles.anchor}>
            {offers}
          </div>
          <Card data-testid="notes-card">
            <CardHeader title="Private notes" />
            <CardBody className={styles.notes}>
              <Pages
                what="notes"
                path={path}
                param="notesBefore"
                first={notes[0]?.id}
                hasOlder={application.hasOlderNotes}
                isOlder={paged.notesBefore !== undefined}
              />
              {notes.length > 0 ? (
                <ul>
                  {notes.map((note) => (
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
      <ActionBar isPhoneOnly data-testid="action-bar">
        {decide}
      </ActionBar>
    </Stack>
  );
}

/** How far they are, as a line of steps. The words are beside it. */
function StagePath({ stage }: { stage: ApplicationStage }) {
  if (stage === 'not_moving_forward') return null;
  const at = PATH.indexOf(stage);
  return (
    <ol className={styles.path} aria-hidden="true">
      {PATH.map((item, index) => (
        <li key={item} data-done={index <= at || undefined} title={STAGE_LABEL[item]} />
      ))}
    </ol>
  );
}

/** The next thing to do as one button: a stage to move to, or the way to its card. */
function MainAction({
  applicationId,
  action,
}: {
  applicationId: number;
  action: NonNullable<NextMove['action']>;
}) {
  if ('stage' in action) {
    return <MoveButton applicationId={applicationId} to={action.stage} label={action.label} />;
  }
  return (
    <ButtonLink href={action.href} variant="primary" block>
      {action.label}
    </ButtonLink>
  );
}

/**
 * What they say about themselves that the resume they sent says too. Quotes only: nothing here is
 * written by Rolish.
 */
function Backed({ application }: { application: ApplicationDetail }) {
  const claims = backedClaims(application);
  if (claims.length === 0) return null;
  return (
    <Card data-testid="why-they-fit">
      <CardHeader
        title="Their resume says it too"
        subtitle="Their own words. The facts have not been checked with anyone."
      />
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
    </Card>
  );
}
