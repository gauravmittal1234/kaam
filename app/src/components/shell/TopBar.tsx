import Link from 'next/link';
import { signOutAction } from '@/app/actions/auth';
import { Avatar, Button } from '@/components/ui';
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
  /** The signed-in person; omit on public pages. */
  user?: { displayName: string | null; email: string; roleLabel: string };
}

/**
 * The bar across the top of every screen. It carries no section links yet: each
 * phase adds its own when the section exists.
 */
export function TopBar({ appName, homeHref, user }: TopBarProps) {
  return (
    <header className={styles.nav}>
      <div className={styles.navIn}>
        <Brand appName={appName} href={homeHref} />
        <span className={styles.spacer} />
        {user ? (
          <div className={styles.me}>
            <Avatar name={user.displayName ?? user.email} size="sm" />
            <div className={styles.who}>
              <div className={styles.name}>{user.displayName ?? user.email}</div>
              <div className={styles.role}>{user.roleLabel}</div>
            </div>
            <form action={signOutAction} className={styles.signOut}>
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
