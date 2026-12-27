import type { ReactNode } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getHiringAttention } from '@/modules/hiring';
import { getAttention } from '@/modules/outreach';
import { Shell } from './Shell';
import { TopBar } from './TopBar';

/** Every candidate screen: signed in, and a candidate, inside the candidate's navigation. */
export async function CandidateFrame({ children }: { children: ReactNode }) {
  const user = await requirePageUser('candidate');
  const [waiting, hiring] = await Promise.all([getAttention(user.id), getHiringAttention(user.id)]);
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
            also: ['/offers', '/notetaker', '/prep'],
            badge: waiting.draftsToApprove,
            badgeLabel: 'follow-up drafts to approve',
          },
          {
            href: '/messages',
            label: 'Messages',
            icon: 'chat',
            badge: waiting.unreadReplies + hiring.unreadMessages,
            badgeLabel: 'new replies and messages',
          },
          { href: '/network', label: 'Network', icon: 'link', also: ['/insiders'] },
          { href: '/groups', label: 'Groups', icon: 'people' },
          { href: '/profile', label: 'Profile', icon: 'user' },
          { href: '/preferences', label: 'Preferences', icon: 'sliders' },
        ]}
        aside={{ href: '/connect-ai', label: 'Connect your AI', icon: 'plug' }}
        accountHref="/account"
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Candidate' }}
      />
      <Shell tabs>{children}</Shell>
    </>
  );
}
