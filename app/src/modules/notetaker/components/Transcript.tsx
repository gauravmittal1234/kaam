import type { GapReason, Mark, TranscriptEntry } from '@/modules/notetaker';
import { formatClock } from '../transcript';
import styles from './notetaker.module.css';

const GAP: Record<GapReason, string> = {
  missing: 'This part never reached Rolish.',
  unreadable: 'This part could not be written up.',
  expired: 'This part was not written up in time.',
  limit: 'This part was not written up: you had used your interview notes for this period.',
  paused: 'Paused.',
};
export const MARK_WORDS: Record<Mark, string> = {
  uncertain:
    'Not certain. No clear speech was found here, so nobody may have said this. Not used for the notes.',
  echo: 'The others said the same words at this moment, so your microphone probably picked them up. Not used for the notes.',
};
const WHOSE = { You: 'Your side', Others: 'Their side', everyone: null };

export function GapLine({ entry }: { entry: Extract<TranscriptEntry, { type: 'gap' }> }) {
  return (
    <li className={styles.gap} data-testid="gap">
      <span className={styles.time}>{formatClock(entry.atMs)}</span>
      <p>
        {WHOSE[entry.whose] ? `${WHOSE[entry.whose]}: ` : ''}
        {GAP[entry.reason]} Until {formatClock(entry.endMs)}.
      </p>
    </li>
  );
}

/** Words to read only: the sample. A person's own can be put right: `Words`. */
export function Transcript({ entries }: { entries: TranscriptEntry[] }) {
  return (
    <ol className={styles.transcript} aria-label="Transcript">
      {entries.map((entry, index) =>
        entry.type === 'turn' ? (
          <li
            key={index}
            id={entry.mark ? undefined : `t${entry.atMs}`}
            className={entry.mark ? styles.marked : undefined}
            data-testid="turn"
            data-speaker={entry.speaker}
            data-mark={entry.mark ?? undefined}
          >
            <span className={styles.time}>{formatClock(entry.atMs)}</span>
            <div>
              <p className={styles.speaker}>{entry.speaker}</p>
              {entry.mark ? <p className={styles.mark}>{MARK_WORDS[entry.mark]}</p> : null}
              <p className={styles.text}>{entry.text}</p>
            </div>
          </li>
        ) : (
          <GapLine key={index} entry={entry} />
        ),
      )}
    </ol>
  );
}
