import type { ReactNode } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getAttention } from '@/modules/outreach';
import { Shell } from './Shell';
import { TopBar } from './TopBar';

/** Every candidate screen: signed in, and a candidate, inside the candidate's navigation. */
export async function CandidateFrame({ children }: { children: ReactNode }) {
  const user = await requirePageUser('candidate');
  const waiting = await getAttention(user.id);
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/home"
        links={[
          { href: '/home', label: 'Home', icon: 'home' },
          { href: '/matches', label: 'Matches', icon: 'briefcase' },
          { href: '/pitches', label: 'Pitches', icon: 'text' },
          {
            href: '/tracker',
            label: 'Tracker',
            icon: 'send',
            badge: waiting.draftsToApprove,
            badgeLabel: 'follow-up drafts to approve',
          },
          {
            href: '/messages',
            label: 'Messages',
            icon: 'chat',
            badge: waiting.unreadReplies,
            badgeLabel: 'new replies',
          },
          { href: '/profile', label: 'Profile', icon: 'user' },
          { href: '/preferences', label: 'Preferences', icon: 'sliders' },
        ]}
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Candidate' }}
      />
      <Shell tabs>{children}</Shell>
    </>
  );
}
