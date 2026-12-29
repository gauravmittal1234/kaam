import { CompanyMark } from '@/components/ui';
import type { SharedRole } from '@/modules/hiring';
import styles from './SharedJob.module.css';

/** The job whose link was opened, beside the way in. Only what the company published. */
export function SharedJob({ job }: { job: SharedRole }) {
  const facts: [string, string][] = [
    ['Place', job.place],
    ['Work', job.work],
    ['Pay', job.pay ?? 'Not given'],
  ];
  return (
    <article className={styles.job} data-testid="shared-job">
      <header>
        <CompanyMark name={job.companyName} size="lg" />
        <p>{job.companyName}</p>
      </header>
      <h2>{job.title}</h2>
      <dl>
        {facts.map(([name, value]) =>
          value ? (
            <div key={name} data-fact={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
    </article>
  );
}
