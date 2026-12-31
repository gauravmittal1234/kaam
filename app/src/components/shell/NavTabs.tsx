'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Drawer, Icon, type IconName } from '@/components/ui';
import styles from './Shell.module.css';

export interface NavLink {
  href: string;
  label: string;
  icon: IconName;
  /** What else the search in the bar finds it by. */
  words?: string;
  /** How many things in this section are waiting for the person. Shown when above zero. */
  badge?: number;
  /** What the number counts, for a screen reader: "new replies". */
  badgeLabel?: string;
  /** Current only on exactly this address, for a home link whose address starts the others. */
  exact?: boolean;
  /** Another part of the same section, at an address of its own. */
  also?: string[];
}

/** A phone has room for five. With more, the fifth place opens the rest. */
const ON_PHONE = 5;

export function isCurrentLink(link: NavLink, pathname: string): boolean {
  const isIn = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  return (
    pathname === link.href || (!link.exact && isIn(link.href)) || Boolean(link.also?.some(isIn))
  );
}

const Count = ({ value, label, testId }: { value: number; label: string; testId?: string }) => (
  <span className={styles.badge} data-testid={testId}>
    {value > 9 ? '9+' : value}
    <span className="visually-hidden"> {label}</span>
  </span>
);

/** Section links: across the top bar on a wide screen, along the bottom on a phone. */
export function NavTabs({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const rest = links.length > ON_PHONE ? links.slice(ON_PHONE - 1) : [];
  const waiting = rest.reduce((sum, link) => sum + (link.badge ?? 0), 0);
  const isInRest = rest.some((link) => isCurrentLink(link, pathname));
  return (
    <nav className={styles.tabs} aria-label="Main">
      {links.map((link) => {
        const isCurrent = isCurrentLink(link, pathname);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={isCurrent ? 'page' : undefined}
            data-wide-only={rest.includes(link) || undefined}
          >
            <Icon name={link.icon} isSolid={isCurrent} />
            <span>{link.label}</span>
            {link.badge ? (
              <Count
                value={link.badge}
                label={link.badgeLabel ?? 'waiting'}
                testId={`nav-badge-${link.href.split('/').at(-1)}`}
              />
            ) : null}
          </Link>
        );
      })}
      {rest.length > 0 ? (
        <>
          <button
            type="button"
            className={styles.moreTab}
            aria-haspopup="dialog"
            data-current={isInRest || undefined}
            onClick={() => setOpenOn(pathname)}
          >
            <Icon name="more" />
            <span>More</span>
            {waiting > 0 ? <Count value={waiting} label="waiting" /> : null}
          </button>
          <Drawer
            title="More"
            // Following a link closes it: it is only open on the page it was opened on.
            isOpen={openOn === pathname}
            onClose={() => setOpenOn(null)}
          >
            <ul className={styles.moreList}>
              {rest.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={isCurrentLink(link, pathname) ? 'page' : undefined}
                    onClick={() => setOpenOn(null)}
                  >
                    <Icon name={link.icon} />
                    <span>{link.label}</span>
                    {link.badge ? <Count value={link.badge} label="waiting" /> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Drawer>
        </>
      ) : null}
    </nav>
  );
}
