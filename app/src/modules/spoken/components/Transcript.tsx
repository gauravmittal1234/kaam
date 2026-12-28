import { questionOf } from '../questions';
import type { HeardAnswer } from '../types';
import styles from './check.module.css';

/** Everything that was said, as it was written down. */
export function Transcript({ answers }: { answers: HeardAnswer[] }) {
  if (answers.length === 0) return null;
  return (
    <details className={styles.transcript}>
      <summary>Everything you said</summary>
      <dl>
        {answers.map(({ question, text, isSpoken }) => (
          <div key={question}>
            <dt>{questionOf(question).ask}</dt>
            <dd>{text ?? (isSpoken ? 'We could not hear anything in this one.' : '')}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
