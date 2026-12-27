import Link from 'next/link';
import { CompanyMark } from '@/components/ui';
import styles from './preferences.module.css';

export interface FitCount {
  /** How many open jobs fit what is saved. */
  count: number;
  /** A few of the companies, to see what kind they are. */
  companies: { name: string; logo: string | null }[];
}

/** What the settings add up to: the real count for what is saved, never a guess. */
export function JobsThatFit({ fit, isEdited }: { fit: FitCount; isEdited: boolean }) {
  return (
    <div className={styles.fit} data-stale={isEdited || undefined}>
      <p>
        <b>{fit.count.toLocaleString('en-IN')}</b>
        <span>{fit.count === 1 ? 'open job fits' : 'open jobs fit'}</span>
      </p>
      {fit.companies.length > 0 ? (
        <div className={styles.marks} aria-hidden="true">
          {fit.companies.map((company) => (
            <CompanyMark key={company.name} name={company.name} logo={company.logo} size="sm" />
          ))}
        </div>
      ) : null}
      {isEdited ? (
        <p role="status">Save to count again.</p>
      ) : fit.count === 0 ? (
        <p>One more place or title brings more.</p>
      ) : (
        <Link href="/matches">See them</Link>
      )}
    </div>
  );
}
