import type { ReactNode } from 'react';
import { getConfig } from '@/lib/config';
import { countHiringWaiting, getHiringPageActor } from '@/modules/hiring';
import { Shell } from './Shell';
import { TopBar } from './TopBar';

/** Every hiring screen: signed in, and a hiring member, inside the hiring navigation. */
export async function HiringFrame({ children }: { children: ReactNode }) {
  const { user, actor, isOnHold } = await getHiringPageActor();
  // Nothing waits for someone who cannot act yet, or while the company is on hold.
  const waiting = actor && !isOnHold ? await countHiringWaiting(actor) : null;
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/hiring"
        links={[
          { href: '/hiring', label: 'Home', icon: 'home', exact: true },
          { href: '/hiring/roles', label: 'Roles', icon: 'briefcase' },
          {
            href: '/hiring/applicants',
            label: 'Applicants',
            icon: 'people',
            also: ['/hiring/applications'],
            badge: waiting?.applicants,
            badgeLabel: 'waiting for you',
          },
          {
            href: '/hiring/messages',
            label: 'Messages',
            icon: 'chat',
            badge: waiting?.messages,
            badgeLabel: 'unread conversations',
          },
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
