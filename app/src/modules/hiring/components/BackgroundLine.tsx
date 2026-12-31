import { shownName } from '@/lib/shown-name';
import { backgroundParts, type Background } from '../background';
import styles from './applicants.module.css';

/** The job and the years, for a row: the job is cut when there is no room, the years never. */
export function BackgroundLine({
  background,
  isCard,
}: {
  background: Background;
  /** A card is narrow: the job without its company. */
  isCard?: boolean;
}) {
  const { job, title, years } = backgroundParts(background);
  if (!job && !years) return null;
  return (
    <span className={styles.background} data-card={isCard || undefined} data-testid="background">
      {job ? <span title={shownName(job)}>{shownName(isCard ? title! : job)}</span> : null}
      {years ? (
        <b>
          {years}
          <span className="visually-hidden"> of experience</span>
        </b>
      ) : null}
    </span>
  );
}
