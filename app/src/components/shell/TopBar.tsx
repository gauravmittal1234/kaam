import Link from 'next/link';
import { signOutAction } from '@/app/actions/auth';
import { AccountMenu, type AccountMenuProps, type MenuLink } from './AccountMenu';
import type { FindItems, Place } from './find-places';
import { Mark, Wordmark } from './Logo';
import { NavTabs, type NavLink } from './NavTabs';
import { QuickSearch } from './QuickSearch';
import styles from './Shell.module.css';
import { UpgradeButton } from './UpgradeBar';

export function Brand({ appName, href }: { appName: string; href: string }) {
  return (
    <Link className={styles.brand} href={href} aria-label={`${appName} home`}>
      <Mark className={styles.mark} />
      {appName === 'Rolish' ? <Wordmark className={styles.word} /> : appName}
    </Link>
  );
}

export interface TopBarProps {
  appName: string;
  homeHref: string;
  /** The main sections: what a person comes back for. Past five, a phone puts them under More. */
  links?: NavLink[];
  /** The signed-in person; omit on public pages. */
  user?: AccountMenuProps['user'];
  /** Everything else, in the menu under the person's picture. */
  menu?: MenuLink[][];
  /**
   * What the bar searches besides its own pages: an address the words are added to, or a look
   * among the person's own things.
   */
  search?: { label: string; href?: string; find?: FindItems };
  /** Pages the search also finds: a part of a section, or something to do. */
  pages?: Place[];
  /** Where a plan is chosen, for who is on the free one. */
  upgradeHref?: string;
  /** A page open to anyone that has a way in for those who have an account. */
  hasSignIn?: boolean;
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
  pages = [],
  upgradeHref,
  hasSignIn,
  signOut = signOutAction,
}: TopBarProps) {
  return (
    <header className={styles.nav}>
      <div className={styles.navIn}>
        <Brand appName={appName} href={homeHref} />
        <span className={styles.spacer} />
        {user && links?.length ? (
          <QuickSearch
            places={[
              ...links.map(({ href, label, icon, words }) => ({ href, label, icon, words })),
              ...(menu?.flat() ?? []).map(({ href, label, icon, words }) => ({
                href,
                label,
                icon,
                words,
              })),
              ...pages,
            ]}
            wordsHref={search?.href}
            wordsLabel={search?.label}
            find={search?.find}
          />
        ) : null}
        {links?.length ? <NavTabs links={links} /> : null}
        {upgradeHref ? <UpgradeButton href={upgradeHref} /> : null}
        {user ? <AccountMenu user={user} groups={menu} tabs={links} signOut={signOut} /> : null}
        {!user && hasSignIn ? (
          <Link className={styles.signIn} href="/sign-in">
            Sign in
          </Link>
        ) : null}
      </div>
    </header>
  );
}
