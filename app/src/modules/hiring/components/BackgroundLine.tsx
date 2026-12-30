import { shownName } from '@/lib/shown-name';
import { backgroundParts, type Background } from '../background';
import styles from './applicants.module.css';

/** The job and the years, for a row: the job is cut when there is no room, the years never. */
export function BackgroundLine({
  background,
  isCard,
}: {
  background: Background;
  /** On a card there is room for two lines of the job, and the years stand under them. */
  isCard?: boolean;
}) {
  const { job, years } = backgroundParts(background);
  if (!job && !years) return null;
  return (
    <span className={styles.background} data-card={isCard || undefined} data-testid="background">
      {job ? <span title={shownName(job)}>{shownName(job)}</span> : null}
      {years ? (
        <b>
          {years}
          <span className="visually-hidden"> of experience</span>
        </b>
      ) : null}
    </span>
  );
}
