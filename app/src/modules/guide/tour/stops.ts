import type { AccountKind } from '@/lib/db/schema';

/**
 * The guided tour: every stop of it, for each side. Safe to import from client components.
 *
 * A stop is a real page and a real control on it. The first of `anchors` that can be seen is lit;
 * the last is always there (a tab of the bar), so that an empty account has something to look at,
 * and the picture then shows what will be there. Words: what it does for the person. Title up to
 * 8 words, text up to 30.
 */
export const PICTURES = [
  'jobs',
  'why',
  'papers',
  'send',
  'web',
  'practice',
  'network',
  'replies',
  'role',
  'compare',
  'told',
  'person',
  'company',
] as const;
export type TourPicture = (typeof PICTURES)[number];

export interface TourStop {
  id: string;
  /** Where it is. `jobId`: the best job of this person, or null while there is none. */
  href: (jobId: number | null) => string;
  /** Selectors, the best first. */
  anchors: readonly string[];
  title: string;
  text: string;
  picture?: TourPicture;
  /** The picture stands in for what is not there yet, so it goes once the real thing is lit. */
  isPictureSpare?: boolean;
  /** Tips that say the same: seen here, they are not shown again. */
  tips?: readonly string[];
}

const tab = (href: string) => `nav[aria-label="Main"] a[href="${href}"]`;
/** What is under the person's picture and not in the bar. */
const ME = 'button[aria-controls="account-menu"]';

const FOR_CANDIDATES: readonly TourStop[] = [
  {
    id: 'jobs',
    href: () => '/matches',
    anchors: ['[data-testid="match-row"]', tab('/matches')],
    title: 'Jobs that fit you, best first',
    text: 'The number is how well a job fits, out of 100. New jobs come in as companies post them.',
    picture: 'jobs',
    isPictureSpare: true,
    tips: ['job-score'],
  },
  {
    id: 'why',
    href: (jobId) => (jobId ? `/matches/${jobId}` : '/matches'),
    anchors: ['[data-tour="why"]', tab('/matches')],
    title: 'Know why before you apply',
    text: 'What they ask for stands beside the line of your work that answers it. If something is missing, we say so.',
    picture: 'why',
    isPictureSpare: true,
  },
  {
    id: 'pitch',
    href: (jobId) => (jobId ? `/matches/${jobId}` : '/matches'),
    // On a phone the button is in the bar at the foot.
    anchors: [
      '[data-tip="job-pitch"] :is(a, button)',
      '[data-phone-only] :is(a, button)',
      tab('/matches'),
    ],
    title: 'One press, and we draft your pitch',
    text: 'Three things for this one job, written from your own facts. Change any word.',
    picture: 'papers',
    tips: ['job-pitch'],
  },
  {
    id: 'send',
    href: (jobId) => (jobId ? `/pitches/new?role=${jobId}` : '/tracker'),
    anchors: ['[data-testid="start-step"]', tab('/tracker')],
    title: 'Nothing goes without your yes',
    text: 'You see who it goes to, you read all of it, and you send it. Applications then keeps each one and what comes next.',
    picture: 'send',
    isPictureSpare: true,
  },
  {
    id: 'web-resume',
    href: () => '/resume/web',
    anchors: ['[data-tour="web-resume"]', tab('/resume')],
    title: 'Your resume is a web page too',
    text: 'One link that shows your work well on any screen. Pick a design, and publish it when you like it.',
    picture: 'web',
    isPictureSpare: true,
  },
  {
    id: 'practice',
    href: () => '/prep',
    anchors: ['[data-testid="practise-first"]', '[data-tour="next-prep"]', tab('/tracker')],
    title: 'Rehearse the interview first',
    text: 'Answer out loud, see what worked, and change one thing. It is private to you.',
    picture: 'practice',
  },
  {
    id: 'network',
    href: () => '/network',
    anchors: ['[data-testid="known-hiring"]', 'nav[aria-label="Network"]', ME],
    title: 'Someone you know may work there',
    text: 'Add the people you know, and see who is at a company with a job for you. Groups are here too, for help from others who are looking.',
    picture: 'network',
  },
  {
    id: 'replies',
    href: () => '/messages',
    anchors: [tab('/messages')],
    title: 'Answers come back here',
    text: 'You read them and reply in one place. Whatever waits for you is on Home as well.',
    picture: 'replies',
  },
];

const FOR_HIRING: readonly TourStop[] = [
  {
    id: 'role',
    href: () => '/hiring/roles/new',
    anchors: ['[data-testid="role-form"] section', tab('/hiring/roles')],
    title: 'Say who you need in a sentence',
    text: 'Fill in the gaps, add what the work is, and see it the way candidates will.',
    picture: 'role',
    isPictureSpare: true,
  },
  {
    id: 'application',
    href: () => '/hiring/sample',
    anchors: ['[data-testid="sample-application"]', tab('/hiring/applicants')],
    title: 'Each person brings an idea',
    text: 'You read how they would do the work before you read the resume. This one is an example to look through.',
  },
  {
    id: 'compare',
    href: () => '/hiring/applicants',
    anchors: [
      '[data-testid="applicants-list"]',
      '[data-testid="no-applicants"]',
      tab('/hiring/applicants'),
    ],
    title: 'Compare people side by side',
    text: 'Score what the role needs. Each of you scores alone first, then you see where you agree.',
    picture: 'compare',
  },
  {
    id: 'answer',
    href: () => '/hiring/messages',
    anchors: [tab('/hiring/messages')],
    title: 'Nobody is left waiting',
    text: 'You choose the answer, and read what they will be told before it goes. Try one.',
    picture: 'told',
    tips: ['applicant-answer'],
  },
  {
    id: 'people',
    href: () => '/hiring/people',
    anchors: ['[data-testid="people-start"]', '[data-testid="people-list"]', tab('/hiring/people')],
    title: 'Or go and find them',
    text: 'These people chose to be found. You see what they can do, and names once you both say yes.',
    picture: 'person',
    isPictureSpare: true,
  },
  {
    id: 'company',
    href: () => '/hiring/verify',
    anchors: ['[data-testid="verified-summary"]', ME],
    title: 'What candidates see of you',
    text: 'Say what you do and add your logo. Invite your team as well, so that you read the same applicants.',
    picture: 'company',
    isPictureSpare: true,
  },
];

export const tourStops = (side: AccountKind): readonly TourStop[] =>
  side === 'candidate' ? FOR_CANDIDATES : FOR_HIRING;

/** The first card, for somebody who said "Not now". */
export const WELCOME = 'welcome';
/** The last card: the one next step, on Home. */
export const LAST = 'next-step';

/** Where to begin a tour again from, on any page: `/home?tour=1`. */
export const TOUR_PARAM = 'tour';
export const tourHome = (side: AccountKind) => (side === 'candidate' ? '/home' : '/hiring');
export const tourHref = (side: AccountKind) => `${tourHome(side)}?${TOUR_PARAM}=1`;

const SECONDS_A_STOP = 15;
/** "about 2 minutes": from the number of stops, never written by hand. */
export const minutesOf = (stops: number) => Math.max(1, Math.round((stops * SECONDS_A_STOP) / 60));

/** What the frame of every screen knows about the tour of this person. */
export interface TourView {
  side: AccountKind;
  /** offer: not answered yet. running: on the way at `stop`. rest: nothing shows by itself. */
  state: 'offer' | 'running' | 'rest';
  stop: string | null;
  jobId: number | null;
  /** Home has their own things on it. Before that the first step comes first. */
  isSetUp: boolean;
  /** What to call them, or null. */
  name: string | null;
}
