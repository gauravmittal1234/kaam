'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Icon, type IconName } from '@/components/ui';
import styles from './Shell.module.css';

export interface NavLink {
  href: string;
  label: string;
  icon: IconName;
  /** How many things in this section are waiting for the person. Shown when above zero. */
  badge?: number;
  /** What the number counts, for a screen reader: "new replies". */
  badgeLabel?: string;
  /** Current only on exactly this address, for a home link whose address starts the others. */
  exact?: boolean;
  /** Another part of the same section, at an address of its own. */
  also?: string[];
}

/** Section links: across the top bar on a wide screen, along the bottom on a phone. */
export function NavTabs({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On a phone the row scrolls sideways: keep the current section in view.
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current]');
    const row = nav.current;
    if (!current || !row || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  return (
    <nav className={styles.tabs} aria-label="Main" ref={nav}>
      {links.map((link) => {
        const isIn = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
        const current =
          pathname === link.href ||
          (!link.exact && isIn(link.href)) ||
          Boolean(link.also?.some(isIn));
        return (
          <Link key={link.href} href={link.href} aria-current={current ? 'page' : undefined}>
            <Icon name={link.icon} />
            <span>{link.label}</span>
            {link.badge ? (
              <span
                className={styles.badge}
                data-testid={`nav-badge-${link.href.split('/').at(-1)}`}
              >
                {link.badge > 9 ? '9+' : link.badge}
                <span className="visually-hidden"> {link.badgeLabel ?? 'waiting'}</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
