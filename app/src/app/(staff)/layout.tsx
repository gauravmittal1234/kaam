import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { requireStaff } from '@/lib/auth/staff-request';
import { getConfig } from '@/lib/config';
import { paymentsMode } from '@/lib/payments-mode';
import { arePlansOn } from '@/modules/plans';
import { staffSignOutAction } from './actions';
import { loadQueueSummaries } from './queues';
import styles from './staff.module.css';

export const metadata: Metadata = { title: 'Staff desk', robots: { index: false, follow: false } };

/**
 * No `loading.tsx` and no `not-found.tsx` here on purpose: anyone who is not staff gets the
 * same 404 page as for an address that does not exist.
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const queues = await loadQueueSummaries(new Date());
  const waiting = (href: string) =>
    queues.filter((queue) => queue.href === href).reduce((sum, queue) => sum + queue.waiting, 0);
  const link = (href: string) => ({ href, badge: waiting(href) });
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/staff"
        links={[
          { href: '/staff', label: 'Desk', icon: 'home', exact: true },
          { ...link('/staff/groups'), label: 'Groups', icon: 'flag' },
          { ...link('/staff/companies'), label: 'Companies', icon: 'briefcase' },
          { ...link('/staff/insiders'), label: 'Insiders', icon: 'people' },
          ...(arePlansOn() || paymentsMode() !== 'off'
            ? [{ ...link('/staff/plans'), label: 'Payments', icon: 'rupee' as const }]
            : []),
          { ...link('/staff/invitations'), label: 'Invitations', icon: 'send' },
          { href: '/staff/pages', label: 'Web pages', icon: 'link' },
          { href: '/staff/waitlist', label: 'Waitlist', icon: 'user' },
          { href: '/staff/answers', label: 'Answers', icon: 'chat' },
          { href: '/staff/log', label: 'Log', icon: 'text' },
        ]}
        // The bar has no room for another one at 1440.
        menu={[[{ href: '/staff/growth', label: 'Growth', icon: 'star' }]]}
        user={{ displayName: staff.name, email: staff.email, roleLabel: 'Staff' }}
        signOut={staffSignOutAction}
      />
      <Shell tabs>
        <div className={styles.page}>{children}</div>
      </Shell>
    </>
  );
}
