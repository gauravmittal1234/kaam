'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Icon, type IconName } from '@/components/ui';
import styles from './Shell.module.css';

export interface MenuLink {
  href: string;
  label: string;
  icon: IconName;
}

export interface AccountMenuProps {
  user: { displayName: string | null; email: string; roleLabel: string };
  /** Groups of links, with a line between them. */
  groups?: MenuLink[][];
  signOut: () => Promise<void>;
}

/**
 * Everything that is not a main section, under the person's picture. Plain links in a panel
 * that opens and closes, so Tab moves through them the way it does on the rest of the page.
 */
export function AccountMenu({ user, groups = [], signOut }: AccountMenuProps) {
  const [openOn, setOpenOn] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  // Following a link closes it: it is only open on the page it was opened on.
  const isOpen = openOn === pathname;
  const name = user.displayName ?? user.email;

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setOpenOn(null);
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      close();
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen]);

  return (
    <div
      className={styles.menu}
      ref={root}
      onBlur={(event) => {
        // Tabbing out of the last item. A press on nothing in particular has no next target.
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpenOn(null);
      }}
    >
      <button
        ref={button}
        type="button"
        className={styles.menuButton}
        aria-expanded={isOpen}
        aria-controls="account-menu"
        onClick={() => setOpenOn(isOpen ? null : pathname)}
      >
        <Avatar name={name} size="sm" />
        <span className={styles.menuWord}>
          Me <Icon name="down" size="sm" />
        </span>
        <span className="visually-hidden">Your menu</span>
      </button>
      <div id="account-menu" className={styles.panel} hidden={!isOpen}>
        <div className={styles.person}>
          <Avatar name={name} />
          <div>
            <p className={styles.name}>{name}</p>
            <p className={styles.role}>
              {user.displayName ? `${user.roleLabel} · ${user.email}` : user.roleLabel}
            </p>
          </div>
        </div>
        {groups.map((links) => (
          <ul key={links[0]?.href} className={styles.group}>
            {links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={pathname === link.href ? 'page' : undefined}
                  onClick={() => setOpenOn(null)}
                >
                  <Icon name={link.icon} />
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        ))}
        <form action={signOut} className={styles.group}>
          <button type="submit">
            <Icon name="exit" />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
