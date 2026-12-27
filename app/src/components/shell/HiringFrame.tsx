import type { ReactNode } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { Shell } from './Shell';
import { TopBar } from './TopBar';

/** Every hiring screen: signed in, and a hiring member, inside the hiring navigation. */
export async function HiringFrame({ children }: { children: ReactNode }) {
  const user = await requirePageUser('hiring');
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/hiring"
        links={[
          { href: '/hiring', label: 'Home', icon: 'home', exact: true },
          { href: '/hiring/roles', label: 'Roles', icon: 'briefcase' },
        ]}
        menu={[
          [
            { href: '/hiring/team', label: 'Team', icon: 'people' },
            { href: '/hiring/account', label: 'Account', icon: 'gear' },
          ],
        ]}
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Hiring' }}
      />
      <Shell tabs>{children}</Shell>
    </>
  );
}
