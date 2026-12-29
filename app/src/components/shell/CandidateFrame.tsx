import type { ReactNode } from 'react';
import { findJobsAction } from '@/app/actions/matches';
import { UnsavedOwner } from '@/components/forms/unsaved';
import { requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { candidateFactsOf, listTips } from '@/modules/guide';
import { TipHost } from '@/modules/guide/components';
import { countSteps, listNextSteps } from '@/modules/next-steps';
import { arePlansOn } from '@/modules/plans';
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
  const interview = steps.find((step) => step.key.startsWith('interview-') && step.when);
  return (
    <>
      <TopBar
        appName={getConfig().appName}
        homeHref="/home"
        links={[
          { href: '/home', label: 'Home', icon: 'home' },
          {
            href: '/matches',
            label: 'Jobs',
            icon: 'briefcase',
            also: ['/jobs', '/companies', '/market'],
          },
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
          { href: '/resume', label: 'Resume', icon: 'file', also: ['/profile', '/job-pages'] },
        ]}
        search={{ href: '/jobs?q=', label: 'jobs', find: findJobsAction }}
        menu={[
          [
            {
              href: '/network',
              label: 'Network',
              icon: 'link',
              note: 'People you know',
              also: ['/insiders'],
            },
            { href: '/groups', label: 'Groups', icon: 'people', note: 'Jobs and advice' },
            {
              href: '/prep',
              label: 'Interview prep',
              icon: 'idea',
              // Close enough to do without the weekday and the year.
              note: interview?.when?.replace(/^\w+ (.*) \d{4},/, '$1,') ?? 'Practise your answers',
              isLive: Boolean(interview),
            },
            {
              href: '/notetaker',
              label: 'Interview notes',
              icon: 'text',
              note: 'What they asked, what you promised',
            },
          ],
          [
            { href: '/profile', label: 'Profile', icon: 'user' },
            { href: '/preferences', label: 'Preferences', icon: 'sliders' },
            { href: '/be-found', label: 'Be found', icon: 'eye' },
            { href: '/invite-friends', label: 'Invite friends', icon: 'send' },
            { href: '/connect-ai', label: 'Connect your AI', icon: 'plug' },
            ...(arePlansOn()
              ? [{ href: '/plans', label: 'Plans and passes', icon: 'rupee' as const }]
              : []),
            { href: '/account', label: 'Account', icon: 'gear' },
            { href: '/how-it-works', label: 'How Rolish works', icon: 'info' },
          ],
        ]}
        user={{ displayName: user.displayName, email: user.email, roleLabel: 'Candidate' }}
      />
      <TipHost tips={tips}>
        <Shell tabs>
          <UnsavedOwner id={user.id}>{children}</UnsavedOwner>
        </Shell>
      </TipHost>
    </>
  );
}
