import { SAW, VOUCHED_BY, type Saw } from '../vouch-rules';
import styles from './vouch.module.css';

/** What a team saw, as another team reads it. The same part on every screen, the preview too. */
export function VouchNote({
  kind,
  companyName,
  line,
  saw,
}: {
  kind: string;
  companyName: string | null;
  /** Null when the words could tell who the person is. */
  line: string | null;
  saw: Saw[];
}) {
  return (
    <figure className={styles.note} data-testid="vouch-note">
      <figcaption>
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <path d="M20 1l5 4.3 6.5-.9 2 6.3 5.8 3.1-1.9 6.2 1.9 6.2-5.8 3.1-2 6.3-6.5-.9-5 4.3-5-4.3-6.5.9-2-6.3L.7 26.2 2.6 20 .7 13.8l5.8-3.1 2-6.3 6.5.9z" />
          <path d="M12.5 20.5l5 5 10-11" />
        </svg>
        <span>
          <b>{VOUCHED_BY}</b>
          {companyName ? `${companyName}, ${kind.toLowerCase()}` : kind}
        </span>
      </figcaption>
      {line ? <blockquote>{line}</blockquote> : null}
      {saw.length > 0 ? (
        <ul aria-label="What they saw">
          {saw.map((key) => (
            <li key={key}>{SAW[key]}</li>
          ))}
        </ul>
      ) : null}
    </figure>
  );
}
