import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ButtonLink, Card, CardHeader, Icon } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getNotes } from '@/modules/notetaker';
import { SUMMARIES_PER_DAY } from '@/modules/notetaker/limits';
import {
  AutoRefresh,
  ConsentRecord,
  DeleteNotesButton,
  isWaiting,
  notetakerStyles as styles,
  PLATFORM,
  RetryNotesButton,
  StateNotice,
  StatusBadge,
  Summary,
  ThankYou,
  titleOf,
  Transcript,
} from '@/modules/notetaker/components';
import { formatDayTime } from '@/modules/outreach/format';

export const metadata: Metadata = {
  title: 'Interview notes',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default async function NotesPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requirePageUser('candidate');
  const { sessionId: raw } = await params;
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  // Only the caller's own is ever loaded. Anyone else's is the same as none.
  const notes = id && id <= 2_147_483_647 ? await getNotes(user.id, id) : null;
  if (!notes) notFound();
  return (
    <div className={styles.stack}>
      <Card>
        <CardHeader
          level={1}
          title={titleOf(notes)}
          subtitle={`${formatDayTime(notes.startedAt)} · ${PLATFORM[notes.platform]}`}
          actions={<StatusBadge notes={notes} />}
        />
        <StateNotice notes={notes} />
        {notes.summaryStatus === 'pending' ? (
          <div className={styles.section}>
            <p>The notes are being written from the transcript. This takes a minute or so.</p>
          </div>
        ) : null}
        {notes.summaryStatus === 'failed' ? (
          <div className={styles.section}>
            {notes.summaryLimitUntil ? (
              <p>
                These notes were not written. Rolish writes notes up to {SUMMARIES_PER_DAY} times in
                24 hours, and you have used them. You can ask for these after{' '}
                {formatDayTime(notes.summaryLimitUntil)}. The transcript is below.
              </p>
            ) : (
              <>
                <p>The notes could not be written. The transcript is below.</p>
                <RetryNotesButton sessionId={notes.id} />
              </>
            )}
          </div>
        ) : null}
        {notes.summaryStatus === 'skipped' ? (
          <div className={styles.section}>
            <p>
              {notes.transcript.some((entry) => entry.type === 'turn')
                ? 'No words here could be tied to clear speech, so there are no notes. What the machine wrote down is below, marked as not certain.'
                : 'No speech was heard in this recording, so there are no notes.'}
            </p>
          </div>
        ) : null}
        {notes.summaryStatus === 'ready' ? (
          <>
            <div className={styles.section}>
              <p className={styles.notice}>
                <Icon name="info" size="sm" />
                <span>
                  Written by an AI from the transcript. Each point shows the words it rests on and
                  when they were said. Check those before you rely on it.
                </span>
              </p>
            </div>
            <Summary notes={notes} />
          </>
        ) : null}
      </Card>

      {notes.thankYouText ? (
        <Card data-testid="thank-you">
          <CardHeader
            title="A thank-you note to start from"
            subtitle="A draft. Rolish does not send it."
          />
          <div className={styles.section}>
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
          </div>
        </Card>
      ) : null}

      {notes.transcript.length > 0 ? (
        <Card id="transcript">
          <CardHeader
            title="Transcript"
            subtitle="Written by a machine. Names and numbers can be wrong, and it can contain words nobody said, most often where it was quiet. “Others” is everyone but you."
          />
          <div className={styles.section}>
            <Transcript entries={notes.transcript} />
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="About this recording" />
        <div className={styles.section}>
          <ConsentRecord notes={notes} />
        </div>
        <div className={styles.section}>
          <DeleteNotesButton sessionId={notes.id} />
        </div>
      </Card>
      <div className={styles.row}>
        <ButtonLink href="/notetaker" variant="quiet" size="sm">
          All interview notes
        </ButtonLink>
        {notes.pitchId ? (
          <ButtonLink href={`/tracker/${notes.pitchId}`} variant="quiet" size="sm">
            This role in the tracker
          </ButtonLink>
        ) : null}
      </div>
      {isWaiting(notes) ? <AutoRefresh /> : null}
    </div>
  );
}
