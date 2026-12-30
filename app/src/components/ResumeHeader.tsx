import type { ReactNode } from 'react';
import { PageHeader, Tabs } from '@/components/ui';
import styles from './ResumeHeader.module.css';

export type ResumeTab = 'design' | 'review' | 'web' | 'linkedin' | 'profile';

/**
 * The top of the parts of the Resume section. One component, so that going from one part to
 * the next moves nothing: the title, one line and the tabs are always in the same place. A phone
 * has the title in its top bar and no line.
 */
export function ResumeHeader({
  current,
  toImprove,
  subtitle,
  actions,
}: {
  current: ResumeTab;
  /** How many things the review would improve now. The same on every part. */
  toImprove: number;
  /** One short line. */
  subtitle: ReactNode;
  /** On a phone only a single `Tucked` or icon belongs here. The main press is in an `ActionBar`. */
  actions?: ReactNode;
}) {
  return (
    <header className={styles.head}>
      <div className={styles.top}>
        <PageHeader title="Resume" subtitle={subtitle} actions={actions} />
      </div>
      <div className={styles.tabs}>
        <Tabs
          label="Your resume"
          current={current}
          options={[
            { value: 'design', label: 'Resume', href: '/resume' },
            {
              value: 'review',
              label: 'Review',
              href: '/resume/review',
              ...(toImprove > 0 ? { count: toImprove } : {}),
            },
            { value: 'web', label: 'Web resume', href: '/resume/web' },
            { value: 'linkedin', label: 'LinkedIn', href: '/resume/linkedin' },
            { value: 'profile', label: 'Profile', href: '/profile' },
          ]}
        />
      </div>
    </header>
  );
}
