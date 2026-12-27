import Link from 'next/link';
import { signOutAction } from '@/app/actions/auth';
import { AccountMenu, type MenuLink } from './AccountMenu';
import { NavTabs, type NavLink } from './NavTabs';
import { QuickSearch } from './QuickSearch';
import styles from './Shell.module.css';

export function Brand({ appName, href }: { appName: string; href: string }) {
  return (
    <Link className={styles.brand} href={href} aria-label={`${appName} home`}>
      <span className={styles.mark} aria-hidden="true" />
      {appName}
    </Link>
  );
}

export interface TopBarProps {
  appName: string;
  homeHref: string;
  /** The main sections: what a person comes back for. Past five, a phone puts them under More. */
  links?: NavLink[];
  /** The signed-in person; omit on public pages. */
  user?: { displayName: string | null; email: string; roleLabel: string };
  /** Everything else, in the menu under the person's picture. */
  menu?: MenuLink[][];
  /** Search the bar offers besides its own pages: the address the words are added to. */
  search?: { href: string; label: string };
  /** For someone whose session is not an ordinary one (the staff desk). */
  signOut?: () => Promise<void>;
}

/** The bar across the top of every screen. */
export function TopBar({
  appName,
  homeHref,
  links,
  user,
  menu,
  search,
  signOut = signOutAction,
}: TopBarProps) {
  return (
    <header className={styles.nav}>
      <div className={styles.navIn}>
        <Brand appName={appName} href={homeHref} />
        <span className={styles.spacer} />
        {user && links?.length ? (
          <QuickSearch
            places={[...links, ...(menu?.flat() ?? [])].map(({ href, label, icon }) => ({
              href,
              label,
              icon,
            }))}
            wordsHref={search?.href}
            wordsLabel={search?.label}
          />
        ) : null}
        {links?.length ? <NavTabs links={links} /> : null}
        {user ? <AccountMenu user={user} groups={menu} signOut={signOut} /> : null}
      </div>
    </header>
  );
}
