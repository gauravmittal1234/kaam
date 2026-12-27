import { Card, CardHeader, Icon } from '@/components/ui';
import type { Check } from './review';
import styles from './form.module.css';

const GROUPS = [
  { kind: 'missing', title: 'Missing' },
  { kind: 'unsure', title: 'Not found in your resume’s words' },
] as const;

/** What needs the person's eye in a profile read from a resume. Each line leads to its place. */
export function CheckList({ checks, onGo }: { checks: Check[]; onGo: (check: Check) => void }) {
  if (checks.length === 0) {
    return (
      <p className={styles.allFound} role="status">
        <Icon name="check" size="sm" />
        Every line below was found in your resume or checked by you. Read it through once, then
        confirm.
      </p>
    );
  }
  return (
    <Card data-testid="profile-checks" className={styles.checks}>
      <CardHeader title="Check these first" subtitle="The rest was found in your resume." />
      {GROUPS.map(({ kind, title }) => {
        const items = checks.filter((check) => check.kind === kind);
        return items.length === 0 ? null : (
          <section key={kind}>
            <h3>{title}</h3>
            <ul>
              {items.map((check) => (
                <li key={check.key}>
                  <button type="button" onClick={() => onGo(check)}>
                    <Icon name={kind === 'missing' ? 'plus' : 'alert'} size="sm" />
                    <span>{check.text}</span>
                    <Icon name="next" size="sm" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </Card>
  );
}
