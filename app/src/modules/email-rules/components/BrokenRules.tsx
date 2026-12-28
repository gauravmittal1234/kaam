import Link from 'next/link';
import { Icon } from '@/components/ui';
import type { BrokenRule } from '../rules';
import styles from './email-rules.module.css';

const quoted = (words: string[]) => words.map((word) => `“${word}”`).join(', ');

/** Above a draft that uses a word the candidate's own rules say never to use. */
export function BrokenRules({ broken }: { broken: BrokenRule[] }) {
  if (broken.length === 0) return null;
  return (
    <div className={styles.broken} role="status" data-testid="broken-rules">
      <Icon name="alert" size="sm" />
      <div>
        <p>
          This draft breaks {broken.length === 1 ? 'one of your rules' : 'some of your rules'}. Edit
          it before you approve.
        </p>
        <ul>
          {broken.map(({ rule, words }) => (
            <li key={rule}>
              <b>{rule}</b>: the draft has {quoted(words)}.
            </li>
          ))}
        </ul>
        <Link href="/preferences#email-rules">Change your rules</Link>
      </div>
    </div>
  );
}
