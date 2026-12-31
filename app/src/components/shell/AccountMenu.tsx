'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useEffect, useRef, useState } from 'react';
import { forgetUnsaved } from '@/components/forms/unsaved';
import { Avatar, Icon, type IconName } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { isCurrentLink, type NavLink } from './NavTabs';
import own from './AccountMenu.module.css';
import styles from './Shell.module.css';

export interface MenuLink {
  href: string;
  label: string;
  icon: IconName;
  /** Another part of the same section, at an address of its own. */
  also?: string[];
  /** What else the search finds it by. */
  words?: string;
  /** What waits there, or what it is for. Shown on the tiles only. */
  note?: string;
  /** The note is a thing that is really coming up, not a description. */
  isLive?: boolean;
}

export interface AccountMenuProps {
  user: {
    displayName: string | null;
    email: string;
    roleLabel: string;
    /** One email is on one side: what to do for the other. */
    otherSide?: string;
    /** Their own page, which their name at the top of the menu leads to. */
    page?: { href: string; label: string };
  };
  /** Groups of links, with a line between them. */
  groups?: MenuLink[][];
  /** The main sections. A page under one of them is marked there and not here. */
  tabs?: NavLink[];
  signOut: () => Promise<void>;
}

/** The page of the menu the person is on, when no main section stands for it. */
export function menuPlace(groups: MenuLink[][], tabs: NavLink[], pathname: string) {
  if (tabs.some((tab) => isCurrentLink(tab, pathname))) return undefined;
  return groups.flat().find((link) => isCurrentLink(link, pathname));
}

/** An address breaks before its @ and after a dot, never inside a word that fits a line. */
function EmailText({ email }: { email: string }) {
  return (email.match(/@?[^@.]*\.?/g) ?? [email]).map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? <wbr /> : null}
      {part}
    </Fragment>
  ));
}

/**
 * Everything that is not a main section, under the person's picture. Plain links in a panel
 * that opens and closes, so Tab moves through them the way it does on the rest of the page.
 */
export function AccountMenu({ user, groups = [], tabs = [], signOut }: AccountMenuProps) {
  const [openOn, setOpenOn] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  // Following a link closes it: it is only open on the page it was opened on.
  const isOpen = openOn === pathname;
  const name = user.displayName ?? user.email;
  const place = menuPlace(groups, tabs, pathname);

  useEffect(() => {
    if (!isOpen) return;
    const close = () => setOpenOn(null);
    const onPointer = (event: PointerEvent) => {
      // On a phone the darkened page around the menu belongs to it, and closes it too.
      const target = event.target as Node;
      if (target === root.current || !root.current?.contains(target)) close();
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

  const person = (
    <>
      <Avatar name={name} size="lg" />
      <div>
        <p className={styles.name}>{user.displayName ?? user.roleLabel}</p>
        <p className={`${styles.email} ${own.email}`} title={user.email}>
          <EmailText email={user.email} />
        </p>
      </div>
    </>
  );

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
        data-current={place ? true : undefined}
        onClick={() => setOpenOn(isOpen ? null : pathname)}
      >
        <Avatar name={name} size="sm" />
        <span className={styles.menuWord}>
          <Icon name="down" size="sm" />
        </span>
        <span className="visually-hidden">
          Me. Your menu{place ? `, you are in ${place.label}` : ''}
        </span>
      </button>
      <div
        id="account-menu"
        className={groups.length > 1 ? `${styles.panel} ${own.wide}` : styles.panel}
        hidden={!isOpen}
      >
        {user.page ? (
          <Link
            href={user.page.href}
            className={`${styles.person} ${own.person}`}
            onClick={() => setOpenOn(null)}
          >
            {person}
            <span className={own.go}>
              <Icon name="user" size="sm" />
              {user.page.label}
            </span>
          </Link>
        ) : (
          <div className={styles.person}>{person}</div>
        )}
        {groups.map((links, index) => (
          <ul
            key={links[0]?.href}
            className={
              groups.length > 1
                ? `${styles.group} ${index === 0 ? own.tiles : own.settings}`
                : styles.group
            }
            // The first of several groups is the tools: two by two, to be seen and not searched.
            data-tiles={(index === 0 && groups.length > 1) || undefined}
          >
            {links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={link === place || pathname === link.href ? 'page' : undefined}
                  onClick={() => setOpenOn(null)}
                >
                  <Icon name={link.icon} />
                  {link.note ? (
                    <span>
                      {link.label}
                      <small
                        data-live={link.isLive || undefined}
                        className={link.isLive ? undefined : phone.wide}
                      >
                        {link.note}
                      </small>
                    </span>
                  ) : (
                    link.label
                  )}
                </Link>
              </li>
            ))}
          </ul>
        ))}
        {/* Always in sight: the rest scrolls behind it where the screen is short. */}
        <form
          action={signOut}
          onSubmit={forgetUnsaved}
          className={`${styles.group} ${own.signOut}`}
        >
          {user.otherSide ? <p className={own.other}>{user.otherSide}</p> : null}
          <button type="submit">
            <Icon name="exit" />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
