import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ButtonLink,
  DeckHead,
  Icon,
  PageHeader,
  TabRow,
  Tucked,
  type IconName,
} from '@/components/ui';
import styles from './head.module.css';

const PLACES = [
  { value: 'for-you', href: '/matches', label: 'For you', icon: 'star' },
  { value: 'all', href: '/jobs', label: 'All jobs', icon: 'search' },
  { value: 'companies', href: '/companies', label: 'Companies', icon: 'people' },
  { value: 'market', href: '/market', label: 'Your market', icon: 'rupee' },
] as const satisfies { value: string; href: string; label: string; icon: IconName }[];
export type JobsPlace = (typeof PLACES)[number]['value'];

/** Jobs that no board gave us: one they found themselves, or a company that posted none. */
export function WaysIn() {
  return (
    <Tucked icon="plus" word="Add a job" label="Add a job or write to a company">
      <ButtonLink href="/matches/add">
        <Icon name="plus" size="sm" />
        Add a job
      </ButtonLink>
      <ButtonLink href="/matches/write">
        <Icon name="edit" size="sm" />
        Write to a company
      </ButtonLink>
    </Tucked>
  );
}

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
    <DeckHead className={styles.head}>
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
    </DeckHead>
  );
}
