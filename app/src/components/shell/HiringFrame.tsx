import type { ReactNode } from 'react';
import { findInHiringAction } from '@/app/actions/hiring';
import { UnsavedOwner } from '@/components/forms/unsaved';
import { isUpgradeClosed } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { loadCompanyStanding } from '@/modules/companies';
import { getTour, hiringFactsOf, listTips, tourHref } from '@/modules/guide';
import { TourHost } from '@/modules/guide/components';
import { countHiringWaiting, getHiringPageActor } from '@/modules/hiring';
import { countInvitedUnread } from '@/modules/people';
import { arePlansOn, getUpgrade } from '@/modules/plans';
import { OtherSideNote } from './OtherSideNote';
import { Shell } from './Shell';
import { HELP_WORDS } from './find-places';
import { TopBar } from './TopBar';
import { UpgradeBar } from './UpgradeBar';

/** Every hiring screen: signed in, and a hiring member, inside the hiring navigation. */
export async function HiringFrame({ children }: { children: ReactNode }) {
  const { user, actor, isOnHold } = await getHiringPageActor();
  const isReviewed = actor ? (await loadCompanyStanding(actor.companyId))?.isReviewed : false;
  // Nothing waits for someone who cannot act yet, or while the company is on hold.
  const [[waiting, invited, tips], tour, upgrade, isClosed] = await Promise.all([
    actor && !isOnHold
      ? Promise.all([
          countHiringWaiting(actor),
          countInvitedUnread(actor),
          listTips(user, hiringFactsOf(actor)),
        ])
      : ([null, 0, []] satisfies [null, 0, never[]]),
    // There is nothing to show around in while the company is on hold.
    isOnHold ? null : getTour(user, { facts: hiringFactsOf(actor) }),
    // Not before the company is reviewed: nothing that is sold does anything until then.
    actor && isReviewed ? getUpgrade({ companyId: actor.companyId }) : null,
    isUpgradeClosed(user.id),
  ]);
  return (
    <>
      {upgrade?.news && !isClosed ? (
        <UpgradeBar {...upgrade} news={upgrade.news} place="over" />
      ) : null}
      <TopBar
        appName={getConfig().appName}
        homeHref="/hiring"
        links={[
          { href: '/hiring', label: 'Home', icon: 'home', exact: true },
          { href: '/hiring/roles', label: 'Roles', icon: 'briefcase', words: 'jobs post vacancy' },
          {
            href: '/hiring/applicants',
            label: 'Applicants',
            icon: 'people',
            also: ['/hiring/applications'],
            badge: waiting?.applicants,
            words: 'candidates interviews notes scores offers board compare who applied',
            badgeLabel: 'waiting for you',
          },
          {
            href: '/hiring/people',
            label: 'Find people',
            icon: 'search',
            words: 'candidates invite invitations invited search',
          },
          {
            href: '/hiring/messages',
            label: 'Messages',
            icon: 'chat',
            badge: waiting ? waiting.messages + invited : undefined,
            words: 'chat conversation reply',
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
              ? [
                  {
                    href: '/hiring/plans',
                    label: 'Plans and passes',
                    icon: 'rupee' as const,
                    words: 'invoice receipt bill payment refund upgrade price',
                  },
                ]
              : []),
            {
              href: '/hiring/account',
              label: 'Account',
              icon: 'gear',
              words:
                'settings notifications emails your name job title email sign out leave delete',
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
        upgradeHref={upgrade?.href}
        user={{
          displayName: user.displayName,
          email: user.email,
          roleLabel: 'Hiring',
          otherSide: 'To look for a job, use another email.',
        }}
      />
      {upgrade?.news && !isClosed ? (
        <UpgradeBar {...upgrade} news={upgrade.news} place="under" />
      ) : null}
      <TourHost tour={tour} tips={tips}>
        <Shell tabs>
          <OtherSideNote kind="hiring" />
          <UnsavedOwner id={user.id}>{children}</UnsavedOwner>
        </Shell>
      </TourHost>
    </>
  );
}
