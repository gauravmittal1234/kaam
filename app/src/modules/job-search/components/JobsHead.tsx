import type { ReactNode } from 'react';
import { ButtonLink, Icon, PageDeck, Tucked, type DeckPlace } from '@/components/ui';

const PLACES = [
  { value: 'for-you', href: '/matches', label: 'For you', icon: 'star' },
  { value: 'ready', href: '/ready', label: 'Ready to apply', short: 'Apply', icon: 'send' },
  { value: 'ready', href: '/ready', label: 'Ready to apply', short: 'Apply', icon: 'send' },
  { value: 'all', href: '/jobs', label: 'All jobs', icon: 'search' },
  { value: 'companies', href: '/companies', label: 'Companies', icon: 'people' },
  { value: 'market', href: '/market', label: 'Your market', icon: 'rupee' },
] as const satisfies readonly DeckPlace[];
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
    <PageDeck
      title="Jobs"
      label="Jobs"
      places={PLACES}
      current={current}
      subtitle={subtitle}
      actions={actions}
    />
  );
}
