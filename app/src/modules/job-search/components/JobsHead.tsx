import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, PageHeader, TabRow, type IconName } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import styles from './head.module.css';

const PLACES = [
  { value: 'for-you', href: '/matches', label: 'For you', icon: 'star' },
  { value: 'ready', href: '/ready', label: 'Ready to apply', short: 'Apply', icon: 'send' },
  { value: 'all', href: '/jobs', label: 'All jobs', icon: 'search' },
  { value: 'companies', href: '/companies', label: 'Companies', icon: 'people' },
  { value: 'market', href: '/market', label: 'Your market', icon: 'rupee' },
] satisfies { value: string; href: string; label: string; short?: string; icon: IconName }[];
export type JobsPlace = 'for-you' | 'ready' | 'all' | 'companies' | 'market';

/** The head of the Jobs area: its name, and the ways to look at the same open jobs. */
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
            {place.short ? (
              <>
                <b className={phone.wide}>{place.label}</b>
                <b className={phone.phone}>{place.short}</b>
              </>
            ) : (
              place.label
            )}
          </Link>
        ))}
      </TabRow>
    </div>
  );
}
