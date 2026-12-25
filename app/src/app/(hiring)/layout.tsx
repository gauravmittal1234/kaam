import type { ReactNode } from 'react';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';

/** Every hiring screen: signed in, and a hiring member. */
export default async function HiringLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser('hiring');
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/hiring"
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Hiring' }}
      />
      <Shell>{children}</Shell>
    </>
  );
}
