import type { Held } from '@/modules/account-deletion/components';
import { getApplyCopy } from '@/modules/apply';
import { listDebriefs } from '@/modules/debrief';
import { listOwnInterviews } from '@/modules/interviews';
import { listSearches } from '@/modules/job-search';
import { getNetworkOverview } from '@/modules/network';
import { listNotes } from '@/modules/notetaker';
import { listOwnOffers } from '@/modules/offers';
import { listPitches } from '@/modules/pitch';
import { listPractice } from '@/modules/practice';
import { listPreps } from '@/modules/prep';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';
import { getWebPage } from '@/modules/resumes';

const some = (count: number, one: string, many = `${one}s`) =>
  count > 0 ? `${count} ${count === 1 ? one : many}` : null;
const both = (...parts: (string | null)[]) => parts.filter(Boolean).join(', ') || null;

/** What Rolish holds about the caller, counted, with who can read each and where it is changed. */
export async function loadHolds(userId: number): Promise<Held[]> {
  const [profile, wants, page, pitches, interviews, offers] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
    getWebPage(userId),
    listPitches(userId),
    listOwnInterviews(userId),
    listOwnOffers(userId),
  ]);
  const [preps, practice, debriefs, notes, network, searches, applying] = await Promise.all([
    listPreps(userId),
    listPractice(userId),
    listDebriefs(userId),
    listNotes(userId),
    getNetworkOverview(userId),
    listSearches(userId),
    getApplyCopy(userId),
  ]);
  const sent = pitches.filter((pitch) => pitch.sentAt || pitch.selfSent).length;
  return [
    {
      icon: 'user',
      title: 'Profile and resume',
      count: profile
        ? both(some(profile.experience.length, 'job'), some(profile.skills.length, 'skill'))
        : null,
      reads: page.isLive ? 'anyone' : 'sent',
      href: '/resume',
    },
    {
      icon: 'rupee',
      title: 'What you want, and your pay',
      count: wants.isSaved ? 'Filled in' : null,
      reads: 'you',
      href: '/preferences',
    },
    {
      icon: 'send',
      title: 'Pitches',
      count: both(some(sent, 'sent', 'sent'), some(pitches.length - sent, 'draft')),
      reads: 'sent',
      href: '/tracker',
    },
    {
      icon: 'file',
      title: 'Ready to apply',
      count: both(
        some(applying.readyApplications.length, 'resume'),
        some(applying.answersToForms.length, 'answer'),
        some(applying.jobSites.length, 'job site'),
      ),
      reads: 'sent',
      href: '/ready',
    },
    {
      icon: 'calendar',
      title: 'Interviews and offers',
      count: both(some(interviews.length, 'interview'), some(offers.length, 'offer')),
      reads: 'company',
      href: '/offers',
    },
    {
      icon: 'idea',
      title: 'Prep and practice',
      count: both(
        some(preps.length, 'plan'),
        some(practice.length, 'practice'),
        some(debriefs.length, 'look back', 'looks back'),
      ),
      reads: 'you',
      href: '/prep',
    },
    {
      icon: 'mic',
      title: 'Interview notes',
      count: some(notes.length, 'interview'),
      reads: 'you',
      href: '/notetaker',
    },
    {
      icon: 'link',
      title: 'Your connections',
      count: some(network.total, 'person', 'people'),
      reads: 'you',
      href: '/network',
    },
    {
      icon: 'search',
      title: 'Saved searches',
      count: some(searches.length, 'search', 'searches'),
      reads: 'you',
      href: '/jobs',
    },
    // Groups are walled off from every other screen, so nothing is counted here.
    {
      icon: 'people',
      title: 'What you wrote in groups',
      count: '',
      reads: 'members',
      href: '/groups',
    },
  ];
}
