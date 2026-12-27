import Link from 'next/link';
import { signOutAction } from '@/app/actions/auth';
import { Avatar, Button, Icon, type IconName } from '@/components/ui';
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
  /** Section links. Only sections that work end to end belong here. */
  links?: NavLink[];
  /** The signed-in person; omit on public pages. */
  user?: { displayName: string | null; email: string; roleLabel: string };
  /** A section kept beside the person's name instead of among the main sections. */
  aside?: { href: string; label: string; icon: IconName };
  /** The person's own account page. Staff have none. */
  accountHref?: string;
  /** For someone whose session is not an ordinary one (the staff desk). */
  signOut?: () => Promise<void>;
}

/** The bar across the top of every screen. Each phase adds its section links when they work. */
export function TopBar({
  appName,
  homeHref,
  links,
  user,
  aside,
  accountHref,
  signOut = signOutAction,
}: TopBarProps) {
  const person = user ? (
    <>
      <Avatar name={user.displayName ?? user.email} size="sm" />
      <span className={styles.who}>
        <span className={styles.name}>{user.displayName ?? user.email}</span>
        <span className={styles.role}>{user.roleLabel}</span>
      </span>
    </>
  ) : null;
  return (
    <header className={styles.nav}>
      <div className={styles.navIn}>
        <Brand appName={appName} href={homeHref} />
        <span className={styles.spacer} />
        {links?.length ? <NavTabs links={links} /> : null}
        {user ? (
          <div className={styles.me}>
            {aside ? (
              <Link className={styles.aside} href={aside.href} title={aside.label}>
                <Icon name={aside.icon} />
                <span className="visually-hidden">{aside.label}</span>
              </Link>
            ) : null}
            {accountHref ? (
              <Link className={styles.account} href={accountHref} title="Your account">
                {person}
                <span className="visually-hidden">Your account</span>
              </Link>
            ) : (
              person
            )}
            <form action={signOut} className={styles.signOut}>
              <Button type="submit" variant="quiet" size="sm">
                Sign out
              </Button>
            </form>
          </div>
        ) : null}
      </div>
    </header>
  );
}
