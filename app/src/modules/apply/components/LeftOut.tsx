import { ButtonLink } from '@/components/ui';
import styles from './apply.module.css';

/** What the copy for their Naukri profile goes without: every recruiter there can read it. */
export function LeftOut({ roleId, lines }: { roleId: number; lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <details className={styles.changes} data-testid="left-out">
      <summary>
        On Naukri without {lines.length === 1 ? 'one line' : `${lines.length} lines`} that name the
        company
      </summary>
      <ul>
        {lines.map((line) => (
          <li key={line}>
            <del>{line}</del>
          </li>
        ))}
        <li>
          <small>Recruiters of other companies can open your profile there.</small>
          <ButtonLink href={`/api/ready/${roleId}/naukri`} size="sm" prefetch={false} download>
            The one for Naukri
          </ButtonLink>
        </li>
      </ul>
    </details>
  );
}
