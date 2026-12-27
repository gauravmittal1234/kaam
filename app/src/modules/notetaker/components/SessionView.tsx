import type { ReactNode } from 'react';
import {
  ButtonLink,
  Card,
  CardBody,
  CardHeader,
  Frame,
  Icon,
  PageHeader,
  Stack,
} from '@/components/ui';
import type { NotesView } from '@/modules/notetaker';
import { SUMMARIES_PER_DAY } from '@/modules/notetaker/limits';
import { formatDayTime } from '@/modules/outreach/format';
import { DeleteNotesButton, RetryNotesButton, ThankYou } from './NotetakerControls';
import {
  ConsentRecord,
  PLATFORM,
  StateNotice,
  StatusBadge,
  Summary,
  titleOf,
  Transcript,
} from './NotetakerViews';
import styles from './notetaker.module.css';

/** One recording: what it came to, then every word. How it was recorded stands beside it. */
export function SessionView({ notes }: { notes: NotesView }) {
  const why = whyNoNotes(notes);
  const isReady = notes.summaryStatus === 'ready';
  return (
    <Stack>
      <PageHeader
        back={{ href: '/notetaker', label: 'Interview notes' }}
        title={titleOf(notes)}
        subtitle={`${formatDayTime(notes.startedAt)} · ${PLATFORM[notes.platform]}`}
        actions={<StatusBadge notes={notes} />}
      />
      <Frame
        kind="rail"
        right={
          <Card>
            <CardHeader title="About this recording" />
            <CardBody className={styles.about}>
              <ConsentRecord notes={notes} />
              {notes.pitchId ? (
                <div>
                  <ButtonLink href={`/tracker/${notes.pitchId}`} size="sm">
                    Open the application
                  </ButtonLink>
                </div>
              ) : null}
              <DeleteNotesButton sessionId={notes.id} />
            </CardBody>
          </Card>
        }
      >
        <StateNotice notes={notes} />
        {isReady || why ? (
          <Card>
            <CardHeader
              title="Notes"
              subtitle={
                isReady
                  ? 'Written by an AI from the transcript. Each point shows the words it rests on and when they were said. Check those before you rely on it.'
                  : undefined
              }
              actions={
                isReady && notes.transcript.length > 0 ? (
                  <ButtonLink href="#transcript" size="sm">
                    Go to the transcript
                  </ButtonLink>
                ) : undefined
              }
            />
            {isReady ? <Summary notes={notes} /> : <div className={styles.section}>{why}</div>}
          </Card>
        ) : null}

        {notes.thankYouText ? (
          <Card data-testid="thank-you">
            <CardHeader
              title="A thank-you note to start from"
              subtitle="A draft. Rolish does not send it."
            />
            <CardBody className={styles.about}>
              <ThankYou
                sessionId={notes.id}
                text={notes.thankYouText}
                canDraftReply={notes.canDraftReply}
              />
              <p className={styles.small}>
                {notes.canDraftReply
                  ? 'As a reply draft it opens in Messages, where you read it once more and approve it before anything is sent.'
                  : 'Copy it into your own email. It can become a reply draft here once someone has written back about this role and you have no other reply open.'}
              </p>
            </CardBody>
          </Card>
        ) : null}

        {notes.transcript.length > 0 ? (
          <Card id="transcript" className={styles.anchor}>
            <CardHeader
              title="Transcript"
              subtitle="Written by a machine. Names and numbers can be wrong, and it can contain words nobody said, most often where it was quiet. “Others” is everyone but you."
            />
            <div className={styles.section}>
              <Transcript entries={notes.transcript} />
            </div>
          </Card>
        ) : null}
      </Frame>
    </Stack>
  );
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
        {formatDayTime(notes.summaryLimitUntil)}. The transcript is below.
      </p>
    ) : (
      <>
        <p>The notes could not be written. The transcript is below.</p>
        <RetryNotesButton sessionId={notes.id} />
      </>
    );
  }
  if (notes.summaryStatus === 'skipped') {
    return (
      <p>
        {notes.transcript.some((entry) => entry.type === 'turn')
          ? 'No words here could be tied to clear speech, so there are no notes. What the machine wrote down is below, marked as not certain.'
          : 'No speech was heard in this recording, so there are no notes.'}
      </p>
    );
  }
  return null;
}
