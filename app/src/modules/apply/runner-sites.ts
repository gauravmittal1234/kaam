import { SITES, isOnDomain } from './sites';
import type { RunnerSite } from './runner-contract';

/** Where Rolish may send an approved application, and what a person reads before they allow it. */

export interface RunnerSiteKind {
  key: RunnerSite;
  name: string;
  /** Exactly these hosts carry its forms. */
  hosts: readonly string[];
  /** Applications in a day in India. Below the site's own number where that is known. */
  perDay: number;
}

export const RUNNER: Record<RunnerSite, RunnerSiteKind> = {
  greenhouse: {
    key: 'greenhouse',
    name: 'Greenhouse',
    hosts: [
      'boards.greenhouse.io',
      'job-boards.greenhouse.io',
      'boards.eu.greenhouse.io',
      'job-boards.eu.greenhouse.io',
    ],
    perDay: 30,
  },
  lever: { key: 'lever', name: 'Lever', hosts: ['jobs.lever.co', 'jobs.eu.lever.co'], perDay: 30 },
  ashby: { key: 'ashby', name: 'Ashby', hosts: ['jobs.ashbyhq.com'], perDay: 30 },
  naukri: { key: 'naukri', name: 'Naukri', hosts: ['naukri.com', 'www.naukri.com'], perDay: 25 },
};

/** The site whose form this address opens. Null: Rolish does not send there. */
export function runnerSiteOf(link: string | null): RunnerSite | null {
  let url: URL;
  try {
    url = new URL(link ?? '');
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  const site = Object.values(RUNNER).find(({ hosts }) => hosts.includes(url.hostname));
  if (!site) return null;
  if (site.key !== 'naukri') return url.pathname.length > 1 ? site.key : null;
  const naukri = SITES.find(({ key }) => key === 'naukri')!;
  return isOnDomain(url.hostname, 'naukri.com') && naukri.job.test(url.pathname) ? 'naukri' : null;
}

export type ChoiceGroup = 'company' | 'naukri';
/** What the person allows, and the words they read. A new wording gets a new `version`. */
export const CHOICES: Record<
  ChoiceGroup,
  { name: string; sites: RunnerSite[]; version: string; points: string[] }
> = {
  company: {
    name: 'Company pages',
    sites: ['greenhouse', 'lever', 'ashby'],
    version: '2026-12-30',
    points: [
      'These are companies’ own forms on Greenhouse, Lever and Ashby. They need no account of yours.',
      'Rolish fills in the form in your Chrome and sends only what you approved.',
      'If a page asks for a check or a code, Rolish stops and you take over.',
    ],
  },
  naukri: {
    name: 'Naukri',
    sites: ['naukri'],
    version: '2026-12-30',
    points: [
      'You are signed in to Naukri in your own Chrome. Rolish never sees your password.',
      'Naukri’s terms forbid collecting its data by machine. We found no rule about filling in forms, and we could not read the terms in full.',
      'Naukri could limit or close your account. Rolish sends at most 25 a day, and stops if Naukri says stop.',
    ],
  },
};
export const groupOf = (site: RunnerSite): ChoiceGroup =>
  site === 'naukri' ? 'naukri' : 'company';
