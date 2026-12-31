import type { ReactNode } from 'react';
import { bestJobId } from '@/app/(candidate)/fresh-matches';
import { findJobsAction } from '@/app/actions/matches';
import { UnsavedOwner } from '@/components/forms/unsaved';
import { isUpgradeClosed, requirePageUser } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { candidateFactsOf, getTour, listTips, tourHref } from '@/modules/guide';
import { TourHost } from '@/modules/guide/components';
import { countSteps, listNextSteps } from '@/modules/next-steps';
import { arePlansOn, getUpgrade } from '@/modules/plans';
import { OtherSideNote } from './OtherSideNote';
import { Shell } from './Shell';
import { isCheckOn } from '@/modules/check';
import { HELP_WORDS, type Place } from './find-places';
import { TopBar } from './TopBar';
import { UpgradeBar } from './UpgradeBar';

/** Parts of pages, and pages one step further in. Found by the search and listed nowhere else. */
const FOUND_BY_NAME: Place[] = [
  { href: '/offers', label: 'Interviews and offers', icon: 'calendar', words: 'dates calendar' },
  { href: '/insiders', label: 'Insiders', icon: 'chat', words: 'talk to somebody who works there' },
  { href: '/jobs#saved', label: 'Saved searches', icon: 'bookmark', words: 'alerts' },
  { href: '/preferences#mailbox', label: 'Gmail', icon: 'send', words: 'mailbox email google' },
  {
    href: '/preferences#emails',
    label: 'Morning email',
    icon: 'bell',
    words: 'alerts notifications',
  },
  { href: '/preferences#email-rules', label: 'Email rules', icon: 'text' },
  {
    href: '/network/side-panel',
    label: 'Side panel',
    icon: 'plug',
    words: 'chrome extension browser',
  },
  { href: '/account#email', label: 'Change your sign-in email', icon: 'gear', words: 'address' },
  {
    href: '/account#delete',
    label: 'Delete my account',
    icon: 'gear',
    words: 'close remove leave',
  },
].map((place) => ({ ...place, isTyped: true }) as Place);

/** Every candidate screen: signed in, and a candidate, inside the candidate's navigation. */
export async function CandidateFrame({ children }: { children: ReactNode }) {
  const user = await requirePageUser('candidate');
  const [steps, tips, tour, upgrade, isClosed] = await Promise.all([
    listNextSteps(user.id),
    listTips(user, candidateFactsOf(user.id)),
    getTour(user, { facts: candidateFactsOf(user.id), findJob: () => bestJobId(user.id) }),
    getUpgrade({ userId: user.id }),
    isUpgradeClosed(user.id),
  ]);
  const waiting = countSteps(steps);
  const interview = steps.find((step) => step.key.startsWith('interview-') && step.when);
  return (
    <>
      {upgrade?.news && !isClosed ? (
        <UpgradeBar {...upgrade} news={upgrade.news} place="over" />
      ) : null}
      <TopBar
        appName={getConfig().appName}
        homeHref="/home"
        links={[
          { href: '/home', label: 'Home', icon: 'home' },
          {
            href: '/matches',
            label: 'Jobs',
            icon: 'briefcase',
            also: ['/ready', '/jobs', '/companies', '/market'],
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
              href: '/progress',
              label: 'Your funnel',
              icon: 'funnel',
              note: 'Your progress',
              words: 'progress weekly goal applications pitches a week',
            },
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
              note: interview?.when?.replace(/^\w+ (.*) \d{4},/, '$1,') ?? 'Practise first',
              isLive: Boolean(interview),
            },
            {
              href: '/notetaker',
              label: 'Interview notes',
              icon: 'text',
              note: 'What was asked',
            },
            ...(isCheckOn()
              ? [
                  {
                    href: '/check',
                    label: 'Is this job real?',
                    icon: 'search' as const,
                    note: 'Check a message',
                    words: 'fake scam fraud check',
                  },
                ]
              : []),
          ],
          [
            {
              href: '/preferences',
              label: 'Preferences',
              icon: 'sliders',
              also: ['/connect-ai'],
            },
            { href: '/be-found', label: 'Be found', icon: 'eye' },
            { href: '/invite-friends', label: 'Invite friends', icon: 'send' },
            ...(arePlansOn()
              ? [{ href: '/plans', label: 'Plans and passes', icon: 'rupee' as const }]
              : []),
            {
              href: '/account',
              label: 'Account',
              icon: 'gear',
              words: 'settings sign out signout log out logout download my data',
            },
            // The tour starts from its page.
            { href: '/how-it-works', label: 'Help', icon: 'info', words: HELP_WORDS },
          ],
        ]}
        // One press from a page that is in the menu or the bar, and found by the search.
        pages={[
          { href: '/profile', label: 'Profile', icon: 'user' },
          {
            href: '/ready',
            label: 'Ready to apply',
            icon: 'send',
            words: 'apply naukri job sites resume',
          },
          { href: '/connect-ai', label: 'Connect your AI', icon: 'plug' },
          {
            href: tourHref('candidate'),
            label: 'Take the tour',
            icon: 'flag',
            words: 'help guide',
          },
          ...FOUND_BY_NAME,
        ]}
        upgradeHref={upgrade?.href}
        user={{
          displayName: user.displayName,
          email: user.email,
          roleLabel: 'Candidate',
          otherSide: 'Hiring too? Sign in with your work email.',
          page: { href: '/profile', label: 'Profile' },
        }}
      />
      {upgrade?.news && !isClosed ? (
        <UpgradeBar {...upgrade} news={upgrade.news} place="under" />
      ) : null}
      <TourHost tour={tour} tips={tips}>
        <Shell tabs>
          <OtherSideNote kind="candidate" />
          <UnsavedOwner id={user.id}>{children}</UnsavedOwner>
        </Shell>
      </TourHost>
    </>
  );
}
