import Link from 'next/link';
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  CompanyMark,
  Icon,
  Popover,
  type BadgeTone,
} from '@/components/ui';
import { shownName } from '@/lib/shown-name';
import {
  formatClock,
  type NotesSummary,
  type NotesView,
  type PointInput,
  type PointKind,
  type TranscriptEntry,
} from '@/modules/notetaker';
import { indiaDate, writeNearDay } from '@/lib/india-time';
import { formatDayTime } from '@/modules/outreach/format';
import { KIND_ORDER, KIND_TITLE } from '../copy';
import { RemindOnDay } from './AfterCall';
import { Fold } from './fold';
import { saysTheSame } from './same-words';
import folds from './fold.module.css';
import styles from './notetaker.module.css';
import own from './words.module.css';

export const PLATFORM: Record<NotesSummary['platform'], string> = {
  meet: 'Google Meet',
  zoom: 'Zoom',
  teams: 'Microsoft Teams',
  other: 'Browser call',
};

export const titleOf = (notes: NotesSummary) =>
  notes.companyName
    ? `${notes.roleTitle}, ${shownName(notes.companyName)}`
    : notes.platform === 'other'
      ? ofWhat(notes)
      : `${PLATFORM[notes.platform]} call`;

/** A recording that belongs to no interview, by how it was made. */
const ofWhat = ({ setting, source }: NotesSummary) =>
  setting === 'memo'
    ? 'What you remembered'
    : source === 'file'
      ? 'A recording you sent'
      : setting === 'room'
        ? 'A conversation'
        : 'A call on your computer';
/** Under the title: where it was. */
export const placeWords = (notes: NotesSummary) =>
  notes.setting === 'call' && notes.platform !== 'other'
    ? PLATFORM[notes.platform]
    : ofWhat(notes).replace('A call on your computer', 'On your computer');

export function StatusBadge({ notes }: { notes: NotesSummary }) {
  const [tone, words]: [BadgeTone, string] =
    notes.status === 'recording'
      ? ['amber', 'Recording']
      : notes.status === 'processing'
        ? ['amber', 'Being written up']
        : notes.status === 'failed'
          ? ['red', 'Not written up']
          : notes.summaryStatus === 'pending'
            ? ['amber', 'Notes on their way']
            : notes.summaryStatus === 'ready'
              ? ['green', 'Ready']
              : ['neutral', notes.summaryStatus === 'failed' ? 'Transcript only' : 'No notes'];
  return <Badge tone={tone}>{words}</Badge>;
}

export const isWaiting = (notes: NotesSummary) =>
  notes.status === 'processing' || (notes.status === 'ready' && notes.summaryStatus === 'pending');

export function NotesList({ items, label }: { items: NotesSummary[]; label: string }) {
  return (
    <ul className={styles.list} aria-label={label}>
      {items.map((notes) => (
        <li key={notes.id} className={styles.opens} data-testid="notes-row">
          {notes.companyName ? (
            <CompanyMark name={notes.companyName} />
          ) : (
            <span className={styles.noMark} aria-hidden="true">
              <Icon name="mic" />
            </span>
          )}
          <div className={styles.who}>
            <Link href={`/notetaker/${notes.id}`}>{titleOf(notes)}</Link>
            <p className={styles.small}>
              {formatDayTime(notes.startedAt)}
              {notes.companyName ? ` · ${placeWords(notes)}` : ' · not linked to a role'}
              {notes.mode === 'mic_only' && notes.setting === 'call'
                ? ' · your microphone only'
                : ''}
            </p>
            {notes.asked || notes.next ? (
              <p className={own.gist}>
                {notes.asked ? (
                  <span>{notes.asked === 1 ? '1 question' : `${notes.asked} questions`}</span>
                ) : null}
                {notes.next ? <span>Next: {notes.next}</span> : null}
              </p>
            ) : null}
          </div>
          <StatusBadge notes={notes} />
        </li>
      ))}
    </ul>
  );
}

/** On the tracker page of the pitch an interview belongs to. */
export function TrackerNotesCard({ items }: { items: NotesSummary[] }) {
  return (
    <Card data-testid="tracker-notes">
      <CardHeader
        title="Interview notes"
        subtitle="Only you can see these. The company cannot."
        actions={
          <ButtonLink href="/notetaker" size="sm" variant="ghost">
            All notes
          </ButtonLink>
        }
      />
      <NotesList items={items} label="Notes for this role" />
    </Card>
  );
}

/** The place in the transcript a time leads to. */
const placeOf = (atMs: number, transcript: TranscriptEntry[]) => {
  const turn = transcript.findLast(
    (entry) => entry.type === 'turn' && entry.mark === null && entry.atMs <= atMs,
  );
  return turn ? `#t${turn.atMs}` : '#transcript';
};

/** The time something was said, linked to that place in the transcript. */
function Moment({ atMs, transcript }: { atMs: number; transcript: TranscriptEntry[] }) {
  return (
    <a className={styles.moment} href={placeOf(atMs, transcript)}>
      <span className="visually-hidden">Said at </span>
      {formatClock(atMs)}
    </a>
  );
}

/** Next to the page's own places: practice stands last, under a heading of its own. */
const SECTIONS = KIND_ORDER.filter((kind) => kind !== 'practice').map((kind) => ({
  kind,
  title: KIND_TITLE[kind],
}));

/** The marks on the line, in few colours: all about the job share one. */
const LEGEND: { title: string; of: PointKind[] }[] = [
  { title: 'What they asked', of: ['question'] },
  { title: 'What you said', of: ['answer'] },
  { title: 'What comes next', of: ['next_step', 'follow_up'] },
  { title: 'About the job', of: ['role', 'team', 'pay', 'process'] },
  { title: 'What landed well', of: ['went_well'] },
];

/** The call as one line, with a mark where each point was said. */
export function TimeLine({
  points,
  transcript,
  lengthMs,
}: {
  points: PointInput[];
  transcript: TranscriptEntry[];
  lengthMs: number;
}) {
  // What an AI suggests was not said at any moment.
  const said = points.filter((point) => !['practice', 'prepare'].includes(point.kind));
  if (said.length === 0) return null;
  const end = Math.max(lengthMs, ...said.map((point) => point.quoteAtMs), 1);
  const kinds = LEGEND.filter(({ of }) => said.some((point) => of.includes(point.kind)));
  // The ends keep a whole mark inside the line.
  const at = (ms: number) => `${(1.5 + (ms / end) * 97).toFixed(2)}%`;
  return (
    <div className={styles.timeLine}>
      <svg width="100%" height="44" aria-hidden="true" focusable="false">
        <rect y="20" width="100%" height="4" rx="2" />
        {said.map((point, index) => (
          <a
            key={index}
            href={placeOf(point.quoteAtMs, transcript)}
            tabIndex={-1}
            data-kind={point.kind}
          >
            <title>{`${formatClock(point.quoteAtMs)} ${point.text}`}</title>
            <circle cx={at(point.quoteAtMs)} cy="22" r="20" className={styles.reach} />
            <circle cx={at(point.quoteAtMs)} cy="22" r="7" className={styles.dot} />
          </a>
        ))}
      </svg>
      <div className={styles.ends}>
        <span>0:00</span>
        <ul>
          {kinds.map(({ of, title }) => (
            <li key={title} data-kind={of[0]}>
              {title}
            </li>
          ))}
        </ul>
        <span>{formatClock(end)}</span>
      </div>
    </div>
  );
}

/** The day somebody named, worked out from their words. */
function DueDay({ point, remindOn }: { point: PointInput; remindOn: number | null }) {
  if (!point.dueOn) return null;
  const isAhead = point.dueOn > indiaDate(new Date());
  return (
    <div className={own.due}>
      <b>{writeNearDay(point.dueOn)}</b>
      {isAhead && remindOn ? (
        <RemindOnDay pitchId={remindOn} day={point.dueOn} text={point.text} />
      ) : null}
    </div>
  );
}

/** The words a point rests on. Where they only repeat the line above, they wait for a press. */
function Quote({ under, children }: { under: string; children: string }) {
  if (!saysTheSame(under, children)) return <q>{children}</q>;
  return (
    <details className={folds.quote}>
      <summary title="Exact words">
        <b aria-hidden="true">”</b>
        <span>Exact words</span>
      </summary>
      <q>{children}</q>
    </details>
  );
}

/** What was said and when. The words it rests on stand under it, quietly. */
export function Points({
  points,
  transcript,
  remindOn = null,
}: {
  points: PointInput[];
  transcript: TranscriptEntry[];
  /** The application a reminder can be set on. */
  remindOn?: number | null;
}) {
  return (
    <ul className={styles.points}>
      {points.map((point, index) => (
        <li key={index} data-testid="point" data-kind={point.kind}>
          <Moment atMs={point.quoteAtMs} transcript={transcript} />
          {point.kind === 'question' ? (
            <Fold
              as="p"
              isPlain
              title={point.text}
              fact={point.answer ? null : 'No answer was found'}
            >
              <div className={`${styles.point} ${folds.holdsQuote}`}>
                <p className={`${styles.said} ${folds.wideOnly}`}>{point.text}</p>
                <Quote under={point.text}>{point.quote}</Quote>
                {point.answer ? (
                  <div className={`${styles.answer} ${folds.holdsQuote}`}>
                    <p className={styles.speaker}>
                      You answered <Moment atMs={point.answer.atMs} transcript={transcript} />
                    </p>
                    <p>{point.answer.text}</p>
                    <Quote under={point.answer.text}>{point.answer.quote}</Quote>
                  </div>
                ) : (
                  <p className={styles.unanswered}>No answer was found in the transcript.</p>
                )}
              </div>
            </Fold>
          ) : (
            <div className={`${styles.point} ${folds.holdsQuote}`}>
              <p className={styles.said}>{point.text}</p>
              <Quote under={point.text}>{point.quote}</Quote>
              <DueDay point={point} remindOn={remindOn} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

const MOVES_SHOWN = 3;

/** What was agreed or promised on the call and still has to be done, as far as it leads the page. */
export const promisedOf = (notes: NotesView): PointInput[] =>
  [
    ...notes.points.filter((point) => point.kind === 'next_step'),
    ...notes.points.filter((point) => point.kind === 'follow_up'),
  ].slice(0, notes.thankYouText ? MOVES_SHOWN - 1 : MOVES_SHOWN);

/** The first thing on a note: up to three things to do, taken from the call. */
export function DoNext({ notes, remindOn }: { notes: NotesView; remindOn: number | null }) {
  const promised = promisedOf(notes);
  const hasRoom = promised.length + (notes.thankYouText ? 1 : 0) < MOVES_SHOWN;
  return (
    <section className={styles.doNext} aria-labelledby="do-next">
      <header>
        <h2 id="do-next">Do next</h2>
        <p>Picked by an AI from the call</p>
      </header>
      <ul>
        {notes.thankYouText ? (
          <li>
            <Icon name="send" />
            <div>
              <h3>Say thank you</h3>
              <p>A short note is written, ready for you to change.</p>
            </div>
            <a href="#thank-you" className={styles.doLink}>
              Read the note
            </a>
          </li>
        ) : null}
        {promised.map((point, index) => (
          <li key={index} data-testid="point" data-kind={point.kind}>
            <Icon name={point.kind === 'next_step' ? 'calendar' : 'check'} />
            <div className={folds.holdsQuote}>
              <h3>{point.text}</h3>
              <Quote under={point.text}>{point.quote}</Quote>
              <DueDay point={point} remindOn={remindOn} />
            </div>
            <a href={placeOf(point.quoteAtMs, notes.transcript)} className={styles.doLink}>
              Said at {formatClock(point.quoteAtMs)}
            </a>
          </li>
        ))}
        {hasRoom ? (
          <li>
            <Icon name="idea" />
            <div>
              <h3>Get ready for the next round</h3>
              <p>The questions they are likely to ask, with your own answers.</p>
            </div>
            <Link href="/prep" className={styles.doLink}>
              Prepare
            </Link>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/** What a closed row tells: the first thing said, with its day in front. */
const factOf = ([first]: PointInput[]): string | null =>
  first ? (first.dueOn ? `${writeNearDay(first.dueOn)}: ${first.text}` : first.text) : null;

/** Everything else that was said. What `DoNext` shows is not said twice. */
export function Summary({ notes, remindOn }: { notes: NotesView; remindOn: number | null }) {
  const promised = promisedOf(notes);
  const of = (kind: PointKind) =>
    notes.points.filter((point) => point.kind === kind && !promised.includes(point));
  const practice = of('practice');
  const sections = SECTIONS.map((section) => ({ ...section, points: of(section.kind) })).filter(
    (section) => section.points.length > 0,
  );
  // On a phone one part stands open: the questions, or what there is when nobody else was recorded.
  const openKind = sections[0]?.kind;
  return (
    <>
      {sections.length === 0 && promised.length === 0 ? (
        <div className={styles.section}>
          <p>Nothing here could be tied to words in the transcript. Read the transcript itself.</p>
        </div>
      ) : null}
      {sections.map((section) =>
        section.kind === openKind ? (
          <section key={section.kind} className={styles.section} data-kind={section.kind}>
            <h3>{section.title}</h3>
            <Points points={section.points} transcript={notes.transcript} remindOn={remindOn} />
          </section>
        ) : (
          <Fold
            key={section.kind}
            as="h3"
            title={section.title}
            fact={factOf(section.points)}
            count={section.points.length}
            className={styles.part}
            data-kind={section.kind}
          >
            <div className={styles.section}>
              <h3 className={folds.wideOnly}>{section.title}</h3>
              {section.kind === 'prepare' ? (
                <div className={styles.row}>
                  <Badge tone="indigo">AI suggestions</Badge>
                </div>
              ) : null}
              <Points points={section.points} transcript={notes.transcript} remindOn={remindOn} />
            </div>
          </Fold>
        ),
      )}
      {practice.length > 0 ? (
        <Fold
          as="h3"
          title="Practice for next time"
          fact="Suggested by an AI"
          count={practice.length}
          className={styles.part}
          data-testid="practice"
          data-kind="practice"
        >
          <div className={styles.section}>
            <div className={styles.row}>
              <h3 className={folds.wideOnly}>Practice for next time</h3>
              <Badge tone="indigo">AI suggestions</Badge>
            </div>
            <p className={styles.small}>Ideas, not a judgement. Leave out what does not fit.</p>
            <Points points={practice} transcript={notes.transcript} />
          </div>
        </Fold>
      ) : null}
    </>
  );
}

const FINISH: Partial<Record<NonNullable<NotesView['finishReason']>, string>> = {
  tab_closed: 'The recording ended when the call’s tab was closed.',
  interrupted: 'The recording was cut short, so the end may be missing.',
  limit: 'The recording stopped at the four-hour limit.',
};

/** What is happening with a recording, in a sentence. Null when there is nothing to say. */
export function StateNotice({ notes }: { notes: NotesView }) {
  const lines: string[] = [];
  if (notes.status === 'recording') {
    lines.push(
      'This is still being recorded, or its browser has not said it is finished. After 24 hours without new audio it is closed and written up as it is.',
    );
  } else if (notes.status === 'processing') {
    lines.push(
      `The audio is being written up: ${notes.progress.done} of ${notes.progress.total} pieces done. You can leave this page.`,
    );
  } else if (notes.status === 'failed') {
    lines.push(
      `There is no transcript. No audio arrived, or none of it could be written up.${notes.hasAudio ? '' : ' No audio is left.'}`,
    );
  }
  const finish = notes.finishReason ? FINISH[notes.finishReason] : null;
  if (finish) lines.push(finish);
  if (lines.length === 0) return null;
  return (
    <p className={styles.notice} data-testid="notes-state">
      <Icon name="info" size="sm" />
      <span>{lines.join(' ')}</span>
    </p>
  );
}

/** What was confirmed, in the candidate's place. Nobody checked it, so nothing more is said. */
function toldText({ noticeMode, micOnlyBasis, confirmedAt }: NotesView['consent']): string {
  if (noticeMode === 'told_participants' || micOnlyBasis === 'told_participants') {
    return `You confirmed this on ${formatDayTime(confirmedAt)}`;
  }
  return micOnlyBasis === 'headphones'
    ? `No. You said you were wearing headphones, on ${formatDayTime(confirmedAt)}`
    : 'Not asked for this recording';
}

export function ConsentRecord({ notes }: { notes: NotesView }) {
  const { consent } = notes;
  return (
    <>
      <dl className={styles.facts}>
        <dt>Recorded</dt>
        <dd>
          {notes.setting === 'memo'
            ? 'You alone, telling what you remember'
            : notes.setting === 'room'
              ? 'Everybody, with one microphone'
              : notes.mode === 'everyone'
                ? 'You and the others on the call'
                : 'Your microphone only'}
        </dd>
        {notes.setting === 'memo' ? null : (
          <>
            <dt>Told the others</dt>
            <dd>{toldText(consent)}</dd>
          </>
        )}
        {consent.employerOverrideAt ? (
          <>
            <dt>Employer’s rule</dt>
            <dd>
              This employer does not allow notetakers. You chose to go on, on{' '}
              {formatDayTime(consent.employerOverrideAt)}
            </dd>
          </>
        ) : null}
        <dt>Audio</dt>
        <dd>
          {notes.status === 'ready' || notes.status === 'failed'
            ? notes.hasAudio
              ? 'Not all deleted yet. Rolish goes on trying until it is'
              : 'Deleted. Rolish keeps the words, not the sound'
            : 'Deleted piece by piece as it is written up'}
        </dd>
      </dl>
      {notes.mode === 'mic_only' && notes.setting === 'call' ? (
        <p className={styles.small}>
          Without headphones your microphone can also have picked up the others. Their words then
          stand under “You”.
        </p>
      ) : null}
      <p className={styles.small}>
        Only you can see this page. It stays until you delete it. Companies on Rolish cannot see
        that it exists.
      </p>
    </>
  );
}

/** The same in one line. It claims no more than the record itself does. */
export function consentFact({ setting, mode, consent, status, hasAudio }: NotesView): string {
  const who =
    setting === 'memo'
      ? 'You alone'
      : consent.noticeMode === 'told_participants' || consent.micOnlyBasis === 'told_participants'
        ? 'You told the others'
        : mode === 'mic_only'
          ? 'Your microphone only'
          : 'You and the others';
  return status === 'ready' && !hasAudio ? `${who}. The sound is deleted` : who;
}

/** What is done with a recording, behind a link. Every promise about the audio is here. */
export function HowItWorks() {
  return (
    <Popover label="What it records, and who sees it" icon="shield" title="Your recordings">
      <p>
        It records only after you press Start, and only once you have told the others. If you wear
        headphones you can choose “Only my own voice” instead.
      </p>
      <p>
        The audio is sent to Rolish and written up by Google’s AI. Each piece is deleted from Rolish
        as soon as its words are saved, and never kept past 72 hours. The notes are made from those
        words by Claude, Anthropic’s AI.
      </p>
      <p>Only you can see the notes. Companies on Rolish cannot see that they exist.</p>
      <p>
        From a computer it hears a call in a tab of Chrome or Edge, and on Windows also the Zoom and
        Teams apps. In person or on speakerphone it uses the microphone. The browser asks for a
        picture too when you share a call. Rolish stops the picture at once and never keeps it.
      </p>
    </Popover>
  );
}
