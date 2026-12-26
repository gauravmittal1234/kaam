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
  signOut = signOutAction,
}: TopBarProps) {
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
            <Avatar name={user.displayName ?? user.email} size="sm" />
            <div className={styles.who}>
              <div className={styles.name}>{user.displayName ?? user.email}</div>
              <div className={styles.role}>{user.roleLabel}</div>
            </div>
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
