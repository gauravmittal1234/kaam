import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, PageHeader, TabRow, type IconName } from '@/components/ui';
import styles from './head.module.css';

const PLACES = [
  { value: 'for-you', href: '/matches', label: 'For you', icon: 'star' },
  { value: 'all', href: '/jobs', label: 'All jobs', icon: 'search' },
  { value: 'companies', href: '/companies', label: 'Companies', icon: 'people' },
  { value: 'market', href: '/market', label: 'Your market', icon: 'rupee' },
] as const satisfies { value: string; href: string; label: string; icon: IconName }[];
export type JobsPlace = (typeof PLACES)[number]['value'];

/** The head of the Jobs area: its name, and the four ways to look at the same open jobs. */
export function JobsHead({
  current,
  subtitle,
  actions,
}: {
  current: JobsPlace;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={styles.head}>
      <PageHeader title="Jobs" subtitle={subtitle} actions={actions} />
      <TabRow label="Jobs" current={current} className={styles.places}>
        {PLACES.map((place) => (
          <Link
            key={place.value}
            href={place.href}
            aria-current={place.value === current ? 'page' : undefined}
          >
            <Icon name={place.icon} size="sm" />
            {place.label}
          </Link>
        ))}
      </TabRow>
    </div>
  );
}
