import Link from 'next/link';
import type { ReactNode } from 'react';
import { DeckHead } from './Deck';
import { Icon, type IconName } from './Icon';
import { PageHeader } from './Page';
import { TabRow } from './TabRow';
import phone from './phone.module.css';
import styles from './PageDeck.module.css';

export interface DeckPlace {
  value: string;
  href: string;
  label: string;
  /** On a phone, where the whole of it has no room. */
  short?: string;
  icon: IconName;
}

/**
 * The top of every page of a section: its places in one row, the same on each of them, and what can
 * be done here at the end of it. The title is seen on a phone alone, in the top bar; with room the
 * bar above and the marked place say it, and it is there for whoever hears the page.
 */
export function PageDeck({
  title,
  label,
  places,
  current,
  subtitle,
  back,
  aside,
  actions,
}: {
  title: string;
  /** What the row of places is called for a screen reader. */
  label: string;
  places: readonly DeckPlace[];
  current: string;
  subtitle?: ReactNode;
  /** Phones only. */
  back?: { href: string; label: string };
  /** A figure or a hint before the actions. Only with room. */
  aside?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <DeckHead className={styles.head}>
      <PageHeader title={title} subtitle={subtitle} actions={actions} back={back} />
      <TabRow label={label} current={current} className={styles.places}>
        {places.map((place) => (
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
      {aside ? <div className={styles.aside}>{aside}</div> : null}
    </DeckHead>
  );
}
