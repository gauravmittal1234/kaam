'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui';
import styles from './Shell.module.css';

export interface NavLink {
  href: string;
  label: string;
  icon: IconName;
}

/** Section links: across the top bar on a wide screen, along the bottom on a phone. */
export function NavTabs({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  return (
    <nav className={styles.tabs} aria-label="Main">
      {links.map((link) => {
        const current = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link key={link.href} href={link.href} aria-current={current ? 'page' : undefined}>
            <Icon name={link.icon} />
            <span>{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
