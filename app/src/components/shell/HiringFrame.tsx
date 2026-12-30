import type { ReactNode } from 'react';
import { findInHiringAction } from '@/app/actions/hiring';
import { getConfig } from '@/lib/config';
import { getTour, hiringFactsOf, listTips, tourHref } from '@/modules/guide';
import { TourHost } from '@/modules/guide/components';
import { countHiringWaiting, getHiringPageActor } from '@/modules/hiring';
import { arePlansOn } from '@/modules/plans';
import { Shell } from './Shell';
import { HELP_WORDS } from './find-places';
import { TopBar } from './TopBar';

/** Every hiring screen: signed in, and a hiring member, inside the hiring navigation. */
export async function HiringFrame({ children }: { children: ReactNode }) {
  const { user, actor, isOnHold } = await getHiringPageActor();
  // Nothing waits for someone who cannot act yet, or while the company is on hold.
  const [[waiting, tips], tour] = await Promise.all([
    actor && !isOnHold
      ? Promise.all([countHiringWaiting(actor), listTips(user, hiringFactsOf(actor))])
      : ([null, []] satisfies [null, never[]]),
    // There is nothing to show around in while the company is on hold.
    isOnHold ? null : getTour(user, { facts: hiringFactsOf(actor) }),
  ]);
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
          { href: '/hiring/people', label: 'Find people', icon: 'search' },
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
            {
              href: '/hiring/verify',
              label: 'Company',
              icon: 'briefcase',
              words: 'settings website logo domain review',
            },
            {
              href: '/hiring/team',
              label: 'Team',
              icon: 'people',
              words: 'invite colleague settings',
            },
            ...(arePlansOn() && actor && !isOnHold
              ? [{ href: '/hiring/plans', label: 'Plans and passes', icon: 'rupee' as const }]
              : []),
            {
              href: '/hiring/account',
              label: 'Account',
              icon: 'gear',
              words: 'settings your name job title email sign out leave delete',
            },
            // The tour starts from its page.
            { href: '/hiring/how-it-works', label: 'Help', icon: 'info', words: HELP_WORDS },
          ],
        ]}
        pages={[
          ...(actor && !isOnHold
            ? [
                {
                  href: '/hiring/roles/new',
                  label: 'Post a role',
                  icon: 'plus' as const,
                  words: 'new job',
                },
              ]
            : []),
          ...(tour
            ? [
                {
                  href: tourHref('hiring'),
                  label: 'Take the tour',
                  icon: 'flag' as const,
                  words: 'help guide',
                },
              ]
            : []),
        ]}
        search={
          actor && !isOnHold
            ? { label: 'people, employers, roles', find: findInHiringAction }
            : undefined
        }
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Hiring' }}
      />
      <TourHost tour={tour} tips={tips}>
        <Shell tabs>{children}</Shell>
      </TourHost>
    </>
  );
}
