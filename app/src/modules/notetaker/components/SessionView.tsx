import type { ReactNode } from 'react';
import {
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Icon,
  PageHeader,
  Popover,
  Stack,
} from '@/components/ui';
import type { NotesView } from '@/modules/notetaker';
import { SUMMARIES_PER_DAY } from '@/modules/notetaker/limits';
import { formatDayTime } from '@/modules/outreach/format';
import { DeleteNotesButton, RetryNotesButton, ThankYou } from './NotetakerControls';
import {
  consentFact,
  ConsentRecord,
  DoNext,
  StateNotice,
  StatusBadge,
  Summary,
  TimeLine,
  titleOf,
  placeWords,
} from './NotetakerViews';
import { Fold } from './fold';
import { AfterCall, OwnMarks, TakeCopy, type AfterCallFacts } from './AfterCall';
import folds from './fold.module.css';
import { Words } from './Words';
import styles from './notetaker.module.css';

/** One recording: the call as a line, what it came to, and every word beside it. */
export function SessionView({ notes, facts }: { notes: NotesView; facts: AfterCallFacts }) {
  const remindOn = facts.canRemind ? notes.pitchId : null;
  const why = whyNoNotes(notes);
  const isReady = notes.summaryStatus === 'ready';
  const hasWords = notes.transcript.length > 0;
  const last = notes.transcript.at(-1);
  const lengthMs = Math.max(
    notes.endedAt ? notes.endedAt.getTime() - notes.startedAt.getTime() : 0,
    last ? (last.type === 'gap' ? last.endMs : last.atMs) : 0,
  );
  const minutes = Math.round(lengthMs / 60_000);
  return (
    <Stack>
      <PageHeader
        isRecord
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title={titleOf(notes)}
        subtitle={[
          formatDayTime(notes.startedAt),
          notes.companyName ? placeWords(notes) : 'not linked to a role',
          ...(minutes > 0 ? [`${minutes} min`] : []),
        ].join(' · ')}
        actions={
          <>
            {notes.status === 'ready' && notes.summaryStatus !== 'pending' ? null : (
              <StatusBadge notes={notes} />
            )}
            {notes.status === 'ready' ? <TakeCopy notes={notes} /> : null}
            {notes.pitchId ? (
              <ButtonLink href={`/tracker/${notes.pitchId}`}>Open the application</ButtonLink>
            ) : null}
          </>
        }
      />
      <StateNotice notes={notes} />
      {isReady ? <DoNext notes={notes} remindOn={remindOn} /> : null}
      {notes.status === 'ready' ? <AfterCall notes={notes} facts={facts} /> : null}
      <div className={styles.note} data-has-words={hasWords || undefined}>
        <div className={styles.noteMain}>
          {isReady || why ? (
            <Card>
              <CardHeader
                title="What was said"
                actions={
                  isReady ? (
                    <Popover label="Written by an AI">
                      <p>
                        An AI wrote these from the transcript. Each point rests on words that were
                        said, with their time. Where they are not shown, press ” to read them. Check
                        them before you rely on it.
                      </p>
                    </Popover>
                  ) : undefined
                }
              />
              {isReady ? (
                <>
                  <div className={folds.wideOnly}>
                    <TimeLine
                      points={notes.points}
                      transcript={notes.transcript}
                      lengthMs={lengthMs}
                    />
                  </div>
                  <Summary notes={notes} remindOn={remindOn} />
                </>
              ) : (
                <div className={styles.section}>{why}</div>
              )}
            </Card>
          ) : null}

          {notes.status === 'ready' || notes.marks.length > 0 ? (
            <Card>
              <Fold
                title="Your own notes"
                fact={notes.marks[0]?.text ?? 'Add something you remember'}
                count={notes.marks.length}
              >
                <div className={folds.wideOnly}>
                  <CardHeader title="Your own notes" subtitle="Typed by you. No AI reads them." />
                </div>
                <CardBody className={styles.about}>
                  <OwnMarks notes={notes} />
                </CardBody>
              </Fold>
            </Card>
          ) : null}

          {notes.thankYouText ? (
            <Card data-testid="thank-you">
              <Fold title="Say thank you" fact="A draft to change. Rolish does not send it">
                <span id="thank-you" className={styles.anchor} />
                <div className={folds.wideOnly}>
                  <CardHeader title="Say thank you" subtitle="A draft. Rolish does not send it." />
                </div>
                <CardBody className={styles.about}>
                  <ThankYou
                    sessionId={notes.id}
                    text={notes.thankYouText}
                    canDraftReply={notes.canDraftReply}
                  />
                  <p className={styles.small}>
                    {notes.canDraftReply
                      ? 'It opens in Messages, where you read it once more and approve it before anything is sent.'
                      : 'Copy it into your own email. It can become a reply draft here once someone has written back about this role and you have no other reply open.'}
                  </p>
                </CardBody>
              </Fold>
            </Card>
          ) : null}
        </div>

        {hasWords ? (
          <section data-page-first className={styles.words} aria-labelledby="transcript-title">
            <Fold title="Transcript" fact={wordsFact(notes, minutes)} className={styles.wordsFold}>
              <span id="transcript" className={styles.anchor} />
              <header>
                <h2 id="transcript-title" className={folds.wideOnly}>
                  Transcript
                </h2>
                <Popover label="Can be wrong">
                  <p>
                    Written by a machine. Names and numbers can be wrong, and it can contain words
                    nobody said, most often where it was quiet. “Others” is everyone but you. Press
                    a name to change who spoke, and the pencil to put words right.
                  </p>
                </Popover>
              </header>
              <Words
                sessionId={notes.id}
                entries={notes.transcript}
                othersName={notes.othersName}
                isEdited={notes.isEdited}
                canRewrite={notes.summaryStatus === 'ready' || notes.summaryStatus === 'skipped'}
              />
            </Fold>
          </section>
        ) : null}

        <Card className={styles.noteFoot}>
          <Fold title="How this was recorded" fact={consentFact(notes)}>
            <div className={folds.wideOnly}>
              <CardHeader title="How this was recorded" />
            </div>
            <CardBody className={styles.about}>
              <ConsentRecord notes={notes} />
              <DeleteNotesButton sessionId={notes.id} />
            </CardBody>
          </Fold>
        </Card>
      </div>
    </Stack>
  );
}

/** What a closed transcript tells: something to put right first, otherwise how long it is. */
function wordsFact(notes: NotesView, minutes: number): string {
  const unknown = notes.transcript.filter(
    (entry) => entry.type === 'turn' && entry.speaker === 'Someone',
  ).length;
  if (unknown > 0) return `Say who spoke in ${unknown === 1 ? '1 line' : `${unknown} lines`}`;
  if (notes.isEdited) return 'You changed it after the notes were written';
  return minutes > 0 ? `Every word of ${minutes} min` : 'Every word';
}

/** Why there are no notes to read, or not yet. Null when there is nothing to say. */
function whyNoNotes(notes: NotesView): ReactNode {
  if (notes.summaryStatus === 'pending') {
    return (
      <p className={styles.notice} role="status">
        <Icon name="clock" size="sm" />
        <span>The notes are being written from the transcript. This takes a minute or so.</span>
      </p>
    );
  }
  if (notes.summaryStatus === 'failed') {
    return notes.summaryLimitUntil ? (
      <p>
        These notes were not written. Rolish writes notes up to {SUMMARIES_PER_DAY} times in 24
        hours, and you have used them. You can ask for these after{' '}
        {formatDayTime(notes.summaryLimitUntil)}. The transcript is still here.
      </p>
    ) : (
      <>
        <p>The notes could not be written. The transcript is still here.</p>
        <RetryNotesButton sessionId={notes.id} />
      </>
    );
  }
  if (notes.summaryStatus === 'skipped') {
    return (
      <p>
        {notes.transcript.some((entry) => entry.type === 'turn')
          ? 'No words here could be tied to clear speech, so there are no notes. The transcript keeps what the machine wrote down, marked as not certain.'
          : 'No speech was heard in this recording, so there are no notes.'}
      </p>
    );
  }
  return null;
}
