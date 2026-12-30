import { registrableDomain } from '@/modules/hiring';
import type { JobFeedProvider } from '@/ports/job-feed';

/** What a pasted link leads to, judged by its address alone. Nothing is opened here. */
export type JobLink =
  /** A public job board Rolish already reads, without AI. No `jobId`: the whole board. */
  | {
      kind: 'board';
      provider: JobFeedProvider;
      token: string;
      jobId: string | null;
      url: string;
    }
  /** Any other public page. Read once, on its own site only. */
  | { kind: 'page'; url: string; domain: string; greenhouseJobId: string | null }
  /** A site that does not let programs read its jobs. It is not tried. */
  | { kind: 'refused'; site: string; url: string }
  /** A WhatsApp or Telegram link: a chat, not a posting. */
  | { kind: 'chat'; url: string }
  /** Not a web address, or one on a private network. */
  | { kind: 'invalid' };

/** Sites that ask people to sign in, or forbid programs, by the domain people know them by. */
const REFUSING: Record<string, string> = {
  'linkedin.com': 'LinkedIn',
  'lnkd.in': 'LinkedIn',
  'naukri.com': 'Naukri',
  'indeed.com': 'Indeed',
  'indeed.co.in': 'Indeed',
  'glassdoor.com': 'Glassdoor',
  'glassdoor.co.in': 'Glassdoor',
  'foundit.in': 'Foundit',
  'monster.com': 'Monster',
  'shine.com': 'Shine',
  'timesjobs.com': 'TimesJobs',
  'apna.co': 'Apna',
  'internshala.com': 'Internshala',
  'hirist.tech': 'Hirist',
  'hirist.com': 'Hirist',
  'iimjobs.com': 'IIMJobs',
  'workindia.in': 'WorkIndia',
  'instahyre.com': 'Instahyre',
  'cutshort.io': 'Cutshort',
  'wellfound.com': 'Wellfound',
  'facebook.com': 'Facebook',
  'instagram.com': 'Instagram',
  'x.com': 'X',
  'twitter.com': 'X',
};
const CHAT = new Set(['whatsapp.com', 'wa.me', 't.me', 'telegram.me', 'telegram.org']);

/** Sites that carry other companies' jobs: never the website of the company that is hiring. */
const JOB_SITES = new Set([
  ...Object.keys(REFUSING),
  ...CHAT,
  'greenhouse.io',
  'lever.co',
  'ashbyhq.com',
  'workable.com',
  'smartrecruiters.com',
  'myworkdayjobs.com',
  'zohorecruit.com',
  'zohorecruit.in',
  'keka.com',
  'darwinbox.in',
  'darwinbox.com',
  'freshteam.com',
  'recruitee.com',
  'bamboohr.com',
  'teamtailor.com',
  'breezy.hr',
  'icims.com',
  'jobvite.com',
  'notion.site',
  'notion.so',
  'google.com',
  'forms.gle',
  'bit.ly',
  'tinyurl.com',
  'medium.com',
  'substack.com',
  'github.com',
  'youtube.com',
]);

export const isJobSite = (domain: string): boolean =>
  JOB_SITES.has(domain) || JOB_SITES.has(domain.split('.').slice(-2).join('.'));

const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NUMBER = /^\d{1,20}$/;
const PRIVATE_ENDING = /\.(local|localhost|internal|intranet|lan|home|corp|arpa|onion)$/;

function board(url: URL): Omit<Extract<JobLink, { kind: 'board' }>, 'kind' | 'url'> | null {
  const host = url.hostname;
  const [first = '', second = '', third = ''] = url.pathname.split('/').filter(Boolean);
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    if (first === 'embed') {
      const token = url.searchParams.get('for') ?? '';
      const id = url.searchParams.get('token') ?? '';
      return TOKEN.test(token)
        ? { provider: 'greenhouse', token, jobId: NUMBER.test(id) ? id : null }
        : null;
    }
    const id = second === 'jobs' ? third : (url.searchParams.get('gh_jid') ?? '');
    return TOKEN.test(first)
      ? { provider: 'greenhouse', token: first, jobId: NUMBER.test(id) ? id : null }
      : null;
  }
  const provider =
    host === 'jobs.lever.co' ? 'lever' : host === 'jobs.ashbyhq.com' ? 'ashby' : null;
  if (!provider || !TOKEN.test(first)) return null;
  return { provider, token: first, jobId: UUID.test(second) ? second.toLowerCase() : null };
}

export function readLink(text: string): JobLink {
  const typed = text.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
  } catch {
    return { kind: 'invalid' };
  }
  const host = url.hostname.replace(/\.$/, '');
  if (
    /\s/.test(typed) ||
    !['http:', 'https:'].includes(url.protocol) ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    PRIVATE_ENDING.test(host)
  ) {
    return { kind: 'invalid' };
  }
  // An IP address, "localhost" and "intranet" have no registrable domain.
  const domain = registrableDomain(host);
  if (!domain) return { kind: 'invalid' };
  url.protocol = 'https:';
  url.hash = '';
  if (CHAT.has(domain)) return { kind: 'chat', url: url.href };
  const site = REFUSING[domain];
  if (site) return { kind: 'refused', site, url: url.href };
  const known = board(url);
  if (known) return { kind: 'board', url: url.href, ...known };
  const jid = url.searchParams.get('gh_jid') ?? '';
  return {
    kind: 'page',
    url: url.href,
    domain,
    greenhouseJobId: NUMBER.test(jid) ? jid : null,
  };
}

const LINK = /(?:https?:\/\/|www\.)[^\s<>"“”]+/i;
const BARE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#]\S*)?$/i;
/** More words than this around a link make it a posting that holds a link. */
const FEW_WORDS = 80;

/** The first web address in a text, without the full stop after it. */
export const firstLinkIn = (text: string): string | null =>
  LINK.exec(text)?.[0].replace(/[).,;:!?\]]+$/, '') ?? null;

/** The link, when that is all somebody pasted, give or take "Check out this job:". */
export function onlyLinkIn(text: string): string | null {
  const typed = text.trim();
  if (BARE.test(typed) || /^[a-z]+:\S+$/i.test(typed)) return typed;
  const link = firstLinkIn(typed);
  return link && typed.length - link.length <= FEW_WORDS ? link : null;
}
