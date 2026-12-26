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
        links={[
          { href: '/home', label: 'Home', icon: 'home' },
          { href: '/matches', label: 'Matches', icon: 'briefcase' },
          { href: '/profile', label: 'Profile', icon: 'user' },
          { href: '/preferences', label: 'Preferences', icon: 'sliders' },
        ]}
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Candidate' }}
      />
      <Shell tabs>{children}</Shell>
    </>
  );
}
