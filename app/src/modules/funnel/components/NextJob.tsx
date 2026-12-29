import type { ReactNode } from 'react';
import { CompanyMark, Icon } from '@/components/ui';
import styles from './plan.module.css';

/** Under this week's count: the one job to go on with, and the button that does it. */
export function NextJob({
  company,
  title,
  about,
  action,
}: {
  /** Null: there is no job to name, and the way to one stands here. */
  company: { name: string; logo: string | null } | null;
  title: string;
  /** The role and the company. Untrusted text: shown as text only. */
  about: ReactNode;
  action: ReactNode;
}) {
  return (
    <section className={styles.next} aria-label="Next" data-testid="plan-next">
      {company ? (
        <CompanyMark name={company.name} logo={company.logo} />
      ) : (
        <Icon name="briefcase" />
      )}
      <div>
        <h3>{title}</h3>
        <p className={styles.about}>{about}</p>
      </div>
      <div>{action}</div>
    </section>
  );
}
