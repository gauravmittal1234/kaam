import type { ReactNode } from 'react';
import {
  ActionBar,
  Avatar,
  BackLink,
  Badge,
  Card,
  CardHeader,
  DotLine,
  ExampleTag,
  Icon,
  Stack,
  TipSlot,
} from '@/components/ui';
import { sharedTextInFull } from '@/lib/shared-facts';
import { shownName } from '@/lib/shown-name';
import type { ApplicationDetail } from '../applications';
import { backgroundOf, backgroundText } from '../background';
import { APPLICATION_STAGES, type ApplicationStage } from '../constants';
import { formatDayTime, SOURCE_TEXT, STAGE_TONE } from '../format';
import { nextMove, type NextMove } from '../next-move';
import type { ScorecardDesk } from '../scorecards';
import { backedClaims, headlineOf, ideaOf } from '../sent-text';
import { CLOSED_STAGES, STAGE_LABEL, toldBy } from '../types';
import phone from '@/components/ui/phone.module.css';
import styles from './application.module.css';
import { Answers } from './Answers';
import { Desk, DeskButton, type DeskKey, type DeskPart } from './Desk';
import { Documents } from './Documents';
import {
  HiringMessageForm,
  MoveButton,
  NoteForm,
  OwnNote,
  PassButton,
  StageMover,
  ThreadSeenMarker,
} from './HiringControls';
import { Pages, Thread } from './parts';
import { ScoresPart } from './Scores';

const PATH: ApplicationStage[] = APPLICATION_STAGES.filter(
  (stage) => stage !== 'not_moving_forward',
);

/** Where the page starts: at what waits, else at what is under way. */
function firstPart(
  { state, paged }: ApplicationDetail,
  move: NextMove,
  isUnread: boolean,
): DeskKey {
  if (paged.notesBefore !== undefined) return 'notes';
  if (paged.messagesBefore !== undefined) return 'messages';
  if (move.action && 'href' in move.action) return move.action.href.slice(1) as DeskKey;
  if (isUnread) return 'messages';
  if (state.offer !== 'none') return 'offer';
  return state.interview === 'none' ? 'messages' : 'interviews';
}

/**
 * One application, as a page to read: who wrote, their idea and the case study behind it. What
 * the team does with it stands beside, one part at a time.
 */
export function ApplicationView({
  application,
  interviews,
  offers,
  scores,
  scorecardLeft,
  doors,
  vouch,
}: {
  application: ApplicationDetail;
  /** Parts for this application from other modules. */
  interviews: ReactNode;
  offers: ReactNode;
  /** What other teams saw in them, and this team's own word for the next one. */
  vouch?: ReactNode;
  scores: ScorecardDesk;
  /** How many more roles can have a scorecard, or that none is left. */
  scorecardLeft?: ReactNode;
  /** The filled button that starts each of them, for when it is the next thing to do. */
  doors: Partial<Record<'interviews' | 'offer', ReactNode>>;
}) {
  const { applicationId, candidateName, stage, messages, declineNotes, notes, paged } = application;
  const path = `/hiring/applications/${applicationId}`;
  const isOlder = paged.messagesBefore !== undefined;
  // Only the newest page marks the thread as read: an older one does not show what is new.
  const isUnread = !isOlder && messages.some((message) => message.isUnread);
  const move = nextMove(application.state);
  const headline = headlineOf(application.resumeBody, candidateName);
  const background = backgroundText(backgroundOf(application.resumeBody));
  const isClosed = CLOSED_STAGES.includes(stage);
  const isReply = move.action && 'href' in move.action && move.action.href === '#messages';
  const parts: DeskPart[] = [
    {
      key: 'messages',
      label: 'Messages',
      isYours: isUnread || application.state.isUnanswered,
      whenOpen: isUnread ? <ThreadSeenMarker applicationId={applicationId} side="hiring" /> : null,
      children: (
        <div data-testid="messages-card">
          {messages.length > 0 || isOlder || declineNotes.length > 0 ? (
            <div className={styles.thread}>
              <Thread
                messages={messages}
                events={declineNotes.map(({ id, text, at }) => ({
                  id: `d${id}`,
                  text: 'Declined, with this line.',
                  note: text,
                  at,
                }))}
                mine="hiring"
                path={path}
                hasOlder={application.hasOlderMessages}
                isOlder={isOlder}
              />
            </div>
          ) : null}
          <div className={styles.reply}>
            <HiringMessageForm applicationId={applicationId} />
          </div>
        </div>
      ),
    },
    {
      key: 'interviews',
      label: 'Interview',
      isYours: application.state.interview === 'times_asked',
      children: interviews,
    },
    {
      key: 'offer',
      label: 'Offer',
      isYours: !isClosed && ['accepted', 'declined'].includes(application.state.offer),
      children: offers,
    },
    {
      key: 'scores',
      label: 'Scores',
      count: scores.othersIn + (scores.own?.submittedAt ? 1 : 0),
      children: (
        <ScoresPart
          applicationId={applicationId}
          roleId={application.roleId}
          candidateName={candidateName}
          desk={scores}
          left={scorecardLeft}
        />
      ),
    },
    {
      key: 'notes',
      label: 'Notes',
      count: notes.length,
      children: (
        <div className={styles.notes} data-testid="notes-card">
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
              {notes.map((note) => {
                const by = (
                  <span>
                    {note.isYours ? 'You' : note.authorName} · {formatDayTime(note.createdAt)}
                    {note.isChanged ? ' · changed' : ''}
                  </span>
                );
                return (
                  <li key={note.id} data-testid="note">
                    {note.isYours ? (
                      <OwnNote applicationId={applicationId} noteId={note.id} body={note.body}>
                        {by}
                      </OwnNote>
                    ) : (
                      <>
                        <p>{note.body}</p>
                        {by}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
          <NoteForm applicationId={applicationId} />
        </div>
      ),
    },
  ];
  const decide = (
    <>
      {move.action ? (
        <div className={styles.main}>
          <MainAction applicationId={applicationId} action={move.action} doors={doors} />
        </div>
      ) : null}
      {isReply ? null : (
        <DeskButton to="messages" variant={move.action ? 'quiet' : 'primary'}>
          Message
        </DeskButton>
      )}
      {isClosed ? null : <PassButton applicationId={applicationId} candidateName={candidateName} />}
    </>
  );
  // What pressing the main button says to them, before it is pressed.
  const words =
    move.action && 'stage' in move.action ? toldBy(move.action.label, move.action.stage) : null;
  return (
    <Stack>
      <BackLink href={`/hiring/roles/${application.roleId}`} label={application.roleTitle} />
      <header className={styles.top}>
        <div className={styles.who}>
          <Avatar name={candidateName} size="xl" />
          <div>
            <h1 data-testid="candidate-name">{candidateName}</h1>
            {background.length > 0 ? (
              <p className={styles.background} data-testid="background">
                {shownName(background.join(' · '))} <ExampleTag of={background.join(' ')} />
              </p>
            ) : headline ? (
              // What they call themselves, only where the resume gives no job to say.
              <DotLine className={styles.headline} items={shownName(headline).split(' · ')} />
            ) : null}
            <div className={styles.shared} data-testid="shared-facts">
              <DotLine
                items={sharedTextInFull(application.shared).map((text) => (
                  <span key={text} data-unsaid={text.endsWith('not shared') || undefined}>
                    {text}
                  </span>
                ))}
              />
            </div>
            <DotLine
              className={styles.quiet}
              items={[
                <span key="role" className={styles.wide}>
                  Applied for {application.roleTitle}
                </span>,
                <span key="source" className={styles.wide}>
                  {SOURCE_TEXT[application.source]}
                </span>,
                <time
                  key="day"
                  className={phone.wide}
                  dateTime={application.receivedAt.toISOString()}
                >
                  {formatDayTime(application.receivedAt)}
                </time>,
                application.roleIsOpen ? null : 'This role is closed',
              ]}
            />
          </div>
          <div className={styles.decision}>
            <div className={styles.decide}>{decide}</div>
            {words ? <p className={styles.told}>{words}</p> : null}
          </div>
        </div>
        {move.isYours ? null : <TipSlot id="applicant-stage" isInset />}
        <div className={styles.stage}>
          <StagePath stage={stage} />
          <Badge tone={STAGE_TONE[stage]}>
            <span data-testid="application-stage">{STAGE_LABEL[stage]}</span>
          </Badge>
          <p
            data-testid="next-move"
            data-yours={move.isYours || undefined}
            data-in-bar={move.action ? '' : undefined}
          >
            {move.text}
          </p>
          <StageMover applicationId={applicationId} candidateName={candidateName} current={stage} />
        </div>
      </header>
      <div className={styles.page}>
        <div className={styles.column}>
          <Card data-testid="application-content" id="sent" className={styles.anchor}>
            <div className={styles.idea}>
              <p className={phone.wide}>Their idea for you</p>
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
            <Documents
              applicationId={applicationId}
              sent={{
                caseStudyTitle: application.caseStudyTitle,
                caseStudyBody: application.caseStudyBody,
                emailSubject: application.emailSubject,
                emailBody: application.emailBody,
                resumeBody: application.resumeBody,
              }}
            />
            <p className={styles.all}>
              {words ? <span className={styles.toldPhone}>{words}</span> : null}
              <span className={phone.wide}>
                This is everything they chose to share. Rolish shows you nothing else about them.
              </span>
              <span className={phone.phone}>This is all they chose to share.</span>
            </p>
          </Card>
        </div>
        <div className={styles.beside}>
          {vouch}
          <Desk parts={parts} first={firstPart(application, move, isUnread)} />
          <Answers answers={application.answers} />
          <Backed application={application} />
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

/** The next thing to do as one button: a stage to move to, or the thing itself. */
function MainAction({
  applicationId,
  action,
  doors,
}: {
  applicationId: number;
  action: NonNullable<NextMove['action']>;
  doors: Partial<Record<string, ReactNode>>;
}) {
  if ('stage' in action) {
    return <MoveButton applicationId={applicationId} to={action.stage} label={action.label} />;
  }
  const part = action.href.slice(1);
  return (
    doors[part] ?? (
      <DeskButton to={part as DeskKey} variant="primary" block>
        {action.label}
      </DeskButton>
    )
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
              {where ? <p className={styles.quiet}>{shownName(where)}</p> : null}
            </details>
          </li>
        ))}
      </ul>
    </Card>
  );
}
