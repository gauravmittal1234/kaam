import type { ReactNode } from 'react';
import { Shell } from '@/components/shell/Shell';
import { TopBar } from '@/components/shell/TopBar';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';

/** Every candidate screen: signed in, and a candidate. */
export default async function CandidateLayout({ children }: { children: ReactNode }) {
  const user = await requirePageUser('candidate');
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/home"
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Candidate' }}
      />
      <Shell>{children}</Shell>
    </>
  );
}
