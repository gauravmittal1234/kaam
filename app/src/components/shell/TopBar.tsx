import Link from 'next/link';
import { signOutAction } from '@/app/actions/auth';
import { AccountMenu, type MenuLink } from './AccountMenu';
import { NavTabs, type NavLink } from './NavTabs';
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
  /** The main sections: what a person comes back for. Five at most on a phone. */
  links?: NavLink[];
  /** The signed-in person; omit on public pages. */
  user?: { displayName: string | null; email: string; roleLabel: string };
  /** Everything else, in the menu under the person's picture. */
  menu?: MenuLink[][];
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
  signOut = signOutAction,
}: TopBarProps) {
  return (
    <header className={styles.nav}>
      <div className={styles.navIn}>
        <Brand appName={appName} href={homeHref} />
        <span className={styles.spacer} />
        {links?.length ? <NavTabs links={links} /> : null}
        {user ? <AccountMenu user={user} groups={menu} signOut={signOut} /> : null}
      </div>
    </header>
  );
}
