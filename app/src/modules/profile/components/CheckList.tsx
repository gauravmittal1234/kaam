import { Button, Icon } from '@/components/ui';
import type { Check } from './review';
import styles from './check.module.css';

/** What needs the person's eye in a profile read from a resume. Each is settled right here. */
export function CheckList({
  checks,
  onGo,
  onAgree,
}: {
  checks: Check[];
  onGo: (check: Check) => void;
  onAgree: (refs: string[]) => void;
}) {
  if (checks.length === 0) {
    return (
      <p className={styles.allFound} role="status">
        <Icon name="check" size="sm" />
        Every line was found in your resume or checked by you.
      </p>
    );
  }
  return (
    <section data-testid="profile-checks" className={styles.checks} aria-label="Check these first">
      <h2>Check these first</h2>
      <ul>
        {checks.map((check) => (
          <li key={check.key} data-kind={check.kind}>
            <Icon name={check.kind === 'missing' ? 'plus' : 'alert'} size="sm" />
            <div>
              <b>{check.text}</b>
              {check.kind === 'unsure' ? <p>Not found in your resume’s words</p> : null}
            </div>
            <div className={styles.answers}>
              {check.refs && check.refs.length > 0 ? (
                <Button size="sm" onClick={() => onAgree(check.refs ?? [])}>
                  It is right
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${check.kind === 'missing' ? 'Add' : 'Change'}: ${check.text}`}
                onClick={() => onGo(check)}
              >
                {check.kind === 'missing' ? 'Add' : 'Change'}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
