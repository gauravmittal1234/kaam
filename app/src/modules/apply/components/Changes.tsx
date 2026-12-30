import type { Change } from '../types';
import styles from './apply.module.css';

/** What was put differently for this job, the old words beside the new. */
export function Changes({ changes }: { changes: Change[] }) {
  if (changes.length === 0) return null;
  return (
    <details className={styles.changes}>
      <summary>
        {changes.length === 1 ? '1 line changed' : `${changes.length} lines changed`}
      </summary>
      <ul>
        {changes.map(({ where, before, after }) => (
          <li key={`${where}${before}`}>
            <small>{where}</small>
            <del>{before}</del>
            <ins>{after}</ins>
          </li>
        ))}
      </ul>
    </details>
  );
}
