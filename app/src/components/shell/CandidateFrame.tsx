import type { ReactNode } from 'react';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { candidateFactsOf, listTips } from '@/modules/guide';
import { TipHost } from '@/modules/guide/components';
import { countSteps, listNextSteps } from '@/modules/next-steps';
import { Shell } from './Shell';
import { TopBar } from './TopBar';

/** Every candidate screen: signed in, and a candidate, inside the candidate's navigation. */
export async function CandidateFrame({ children }: { children: ReactNode }) {
  const user = await requirePageUser('candidate');
  const [steps, tips] = await Promise.all([
    listNextSteps(user.id),
    listTips(user, candidateFactsOf(user.id)),
  ]);
  const waiting = countSteps(steps);
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/home"
        links={[
          { href: '/home', label: 'Home', icon: 'home' },
          { href: '/matches', label: 'Jobs', icon: 'briefcase' },
          {
            href: '/tracker',
            label: 'Applications',
            icon: 'send',
            also: ['/progress', '/pitches', '/offers', '/notetaker', '/prep'],
            badge: waiting.applications,
            badgeLabel: 'waiting for you',
          },
          {
            href: '/messages',
            label: 'Messages',
            icon: 'chat',
            badge: waiting.messages,
            badgeLabel: 'waiting for you',
          },
          { href: '/resume', label: 'Resume', icon: 'file', also: ['/profile'] },
        ]}
        search={{ href: '/matches?q=', label: 'jobs' }}
        menu={[
          [
            { href: '/network', label: 'Network', icon: 'link' },
            { href: '/groups', label: 'Groups', icon: 'people' },
            { href: '/prep', label: 'Interview prep', icon: 'idea' },
            { href: '/notetaker', label: 'Interview notes', icon: 'text' },
          ],
          [
            { href: '/profile', label: 'Profile', icon: 'user' },
            { href: '/preferences', label: 'Preferences', icon: 'sliders' },
            { href: '/connect-ai', label: 'Connect your AI', icon: 'plug' },
            { href: '/account', label: 'Account', icon: 'gear' },
            { href: '/how-it-works', label: 'How Rolish works', icon: 'info' },
          ],
        ]}
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Candidate' }}
      />
      <Shell tabs>{children}</Shell>
      <TipHost tips={tips} />
    </>
  );
}
