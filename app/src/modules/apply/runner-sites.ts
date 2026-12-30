import { linkOnSite } from './mail/links';
import {
  COMPANY_SITES,
  PORTAL_SITES,
  RUNNER_SITES,
  type PortalSite,
  type RunnerSite,
} from './runner-contract';
import { siteOf } from './sites';

/** Where Rolish may send an approved application, and what a person reads before they allow it. */

const COMPANY_HOSTS: Record<(typeof COMPANY_SITES)[number], { name: string; hosts: string[] }> = {
  greenhouse: {
    name: 'Greenhouse',
    hosts: [
      'boards.greenhouse.io',
      'job-boards.greenhouse.io',
      'boards.eu.greenhouse.io',
      'job-boards.eu.greenhouse.io',
    ],
  },
  lever: { name: 'Lever', hosts: ['jobs.lever.co', 'jobs.eu.lever.co'] },
  ashby: { name: 'Ashby', hosts: ['jobs.ashbyhq.com'] },
};

export const isPortal = (site: RunnerSite): site is PortalSite =>
  (PORTAL_SITES as readonly string[]).includes(site);
export const isRunnerSite = (key: string): key is RunnerSite =>
  (RUNNER_SITES as readonly string[]).includes(key);

export const nameOf = (site: RunnerSite): string =>
  isPortal(site) ? siteOf(site)!.name : COMPANY_HOSTS[site].name;
/** Where it is sent, in a sentence. */
export const placeName = (site: RunnerSite): string =>
  isPortal(site) ? nameOf(site) : 'the company’s page';

/** Portals whose form the runner knows. On the others the person fills it in. */
const WITH_RECIPE: readonly RunnerSite[] = [...COMPANY_SITES, 'naukri', 'linkedin', 'indeed'];
/**
 * Who does the last press. `rolish`: always Rolish. `after_first`: Rolish, once the site has
 * confirmed one that Rolish filled in. `person`: always the person. `by_hand`: the person fills it in too.
 */
export type Presses = 'rolish' | 'after_first' | 'person' | 'by_hand';
export function pressesOn(site: RunnerSite): Presses {
  if (!isPortal(site)) return 'rolish';
  if (!WITH_RECIPE.includes(site)) return 'by_hand';
  return site === 'indeed' ? 'person' : 'after_first';
}

/** Applications in a day in India. Below the site's own number where that is known. */
const PER_DAY: Partial<Record<RunnerSite, number>> = { naukri: 25, linkedin: 10, indeed: 10 };
export const perDayOn = (site: RunnerSite): number => PER_DAY[site] ?? 15;

/**
 * The form this address opens, on its own site and nowhere else, without what follows a person
 * around. Null: Rolish does not send there.
 */
export function runnerLinkAt(link: string | null): { site: RunnerSite; url: string } | null {
  let url: URL;
  try {
    url = new URL(link ?? '');
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  for (const site of COMPANY_SITES) {
    if (COMPANY_HOSTS[site].hosts.includes(url.hostname)) {
      return url.pathname.length > 1 ? { site, url: url.href } : null;
    }
  }
  for (const site of PORTAL_SITES) {
    const found = linkOnSite(url.href, siteOf(site)!);
    if (found?.isJob) return { site, url: found.url };
  }
  return null;
}
export const runnerSiteOf = (link: string | null): RunnerSite | null =>
  runnerLinkAt(link)?.site ?? null;

export type ChoiceGroup = 'company' | PortalSite;
export interface Choice {
  name: string;
  sites: RunnerSite[];
  /** A new wording gets a new version. */
  version: string;
  points: string[];
}

/** What each portal's rules say and what it can do, as docs/research/18 found it. Nothing more. */
const forbids = (name: string) => [
  `${name}’s rules do not allow tools that apply for you. It can restrict or close your account.`,
];
const unread = (name: string) => [
  `We could not read ${name}’s rules, so we do not know what they allow.`,
  'It could limit or close your account.',
];
const RULES: Record<PortalSite, string[]> = {
  naukri: [
    'Naukri’s terms forbid collecting its data by machine. We found no rule about filling in forms, and we could not read the terms in full.',
    'Naukri could limit or close your account.',
  ],
  linkedin: forbids('LinkedIn'),
  indeed: forbids('Indeed'),
  cutshort: forbids('Cutshort'),
  apna: forbids('Apna'),
  foundit: [
    'Foundit’s terms forbid copying its pages by machine. We found no rule about filling in forms.',
    'It can stop your access.',
  ],
  shine: [
    'Shine’s terms forbid robots and similar tools without its written consent. We found no rule about filling in forms.',
    'It can suspend your account.',
  ],
  timesjobs: unread('TimesJobs'),
  instahyre: [
    'We saw only a copy of Instahyre’s terms, which may be old. It forbids collecting its data by machine.',
    'It can delete accounts that break its terms.',
  ],
  hirist: [
    'Hirist’s terms say that robots are kept out. We found no rule about filling in forms.',
    'It can stop your access.',
  ],
  iimjobs: [
    'IIMJobs’s terms say that robots are kept out. We found no rule about filling in forms.',
    'It can stop your access.',
  ],
  internshala: [
    'Internshala’s terms forbid collecting its pages by machine. We found no rule about filling in forms.',
    'It can close an account with or without a reason.',
  ],
  wellfound: [
    'Wellfound’s terms forbid tools that load the site more than a person could. Filling in one form is not clearly forbidden.',
    'It could limit or close your account.',
  ],
  workindia: unread('WorkIndia'),
  glassdoor: [
    'We could not open Glassdoor’s terms. Older ones forbid tools without its written permission, and it belongs to Indeed.',
    'It could limit or close your account.',
  ],
};

const PORTAL_VERSION = '2026-12-31';
const portalChoice = (site: PortalSite): Choice => ({
  name: nameOf(site),
  sites: [site],
  version: PORTAL_VERSION,
  points: [
    ...RULES[site],
    `You stay signed in there in your own Chrome. Rolish never sees your password.`,
    `At most ${perDayOn(site)} a day, and Rolish stops if ${nameOf(site)} says stop.`,
  ],
});

/**
 * What they choose for the resume on Naukri, and the words they read. Naukri sends the resume of
 * their profile, so this is asked when Naukri is switched on.
 */
export const RESUME_WORDING = {
  version: '2026-12-31',
  why: 'Naukri sends the resume that is on your profile there.',
  update: {
    title: 'Update my Naukri resume before each application',
    text: 'Each company gets the one made for its job. It replaces the resume that recruiters find on your Naukri profile, until your usual one goes back.',
  },
  leave: {
    title: 'Always send the one that is there',
    text: 'Rolish never touches your profile. Every company gets the same resume.',
  },
} as const;

/** What the person allows, and the words they read. */
export const CHOICES = {
  company: {
    name: 'Company pages',
    sites: [...COMPANY_SITES],
    version: '2026-12-30',
    points: [
      'These are companies’ own forms on Greenhouse, Lever and Ashby. They need no account of yours.',
      'Rolish fills in the form in your Chrome and sends only what you approved.',
      'If a page asks for a check or a code, Rolish stops and you take over.',
    ],
  },
  ...Object.fromEntries(PORTAL_SITES.map((site) => [site, portalChoice(site)])),
} as Record<ChoiceGroup, Choice>;
export const CHOICE_GROUPS: readonly ChoiceGroup[] = ['company', ...PORTAL_SITES];
export const groupOf = (site: RunnerSite): ChoiceGroup => (isPortal(site) ? site : 'company');
