import { indiaCityOf } from '@/modules/roles';
import { SITES, siteOf, type JobSiteKind } from '../sites';
import { linkOnSite, siteAt } from './links';
import { cleanLine, MAIL_CHARS } from './text';

/**
 * The jobs a job site's own email names, or the job it says it has an application for. Plain rules
 * and no AI. All of it is text from outside: only a title, a company, a city and a link on the
 * site's own domain ever leave this file.
 *
 * NOT VERIFIED AGAINST REAL EMAILS: the shapes are written from general knowledge of these emails
 * and tried on examples of our own (fixtures.ts). What does not fit a shape is left out.
 */

export interface MailJob {
  title: string;
  company: string;
  /** As the email writes the place. */
  place: string;
  url: string | null;
}
export type MailRead =
  | { kind: 'jobs'; site: string; jobs: MailJob[]; skipped: number }
  | { kind: 'received'; site: string; job: { title: string; company: string; url: string | null } }
  | { kind: 'nothing'; site: string | null };

export const MOST_JOBS = 40;
const MOST_LINES = 4000;
/** A tracking link can be long; a line of words beside it is not. */
const MOST_IN_A_LINE = 4000;

interface Line {
  text: string;
  link: { url: string; isJob: boolean } | null;
}

const URL_IN = /<(https?:\/\/[^\s<>]+)>|(https?:\/\/[^\s<>"]+)/gi;

const BUTTON =
  /^(?:view|see|apply|save|open|easy apply|quick apply|know more|read more|more|details|click|show|get|unsubscribe|manage|edit|update|settings|help|privacy|terms)\b.{0,40}$/i;
const NOISE = [
  /^[\s\-–—_=*·•|.]*$/,
  /^(?:new|promoted|sponsored|hot|urgent|featured|easily apply|easy apply|actively (?:hiring|recruiting)|be an early applicant|fast growing|early applicant|verified)$/i,
  /this company is actively/i,
  /\b\d+\s+(?:school|company|connection|alum|applicant|review)/i,
  /₹|\brs\.?\s?\d|\binr\b|\blpa\b|\blacs?\b|\blakhs?\b|\bper (?:month|year|annum)\b|not disclosed|\ba (?:month|year)\b/i,
  /^\d+\s*(?:-|to|–)?\s*\d*\+?\s*(?:yrs?|years?)\b/i,
  /\b(?:\d+|an?|few)\+?\s+(?:minutes?|hours?|days?|weeks?|months?)\s+ago\b|^(?:today|yesterday|just now|just posted)$/i,
  /^posted\b/i,
  /^\(?\d(?:\.\d)?\)?(?:\s*(?:★|stars?|rating).*)?$/i,
  /^(?:full|part)[- ]time$|^(?:internship|contract|permanent|hybrid|on-?site|work from office)$/i,
];
const isNoise = (text: string) => NOISE.some((pattern) => pattern.test(text));
const REMOTE = /\b(?:remote|work from home|wfh|pan india|anywhere in india)\b/i;
const isPlace = (text: string) =>
  text.length <= 90 && (REMOTE.test(text) || indiaCityOf(text) !== null || /^india$/i.test(text));
const isName = (text: string, max: number) =>
  text.length >= 2 &&
  text.length <= max &&
  /\p{L}{2}/u.test(text) &&
  !/[.!?]$/.test(text.replace(/\b(?:Ltd|Inc|Pvt|Co|Corp|Sr|Jr)\.$/i, '')) &&
  !/^(?:hi|hello|dear|hey|your|you|we|here|these|jobs?\b.* (?:for you|matching)|top jobs|recommended)\b/i.test(
    text,
  );

function linesOf(text: string, site: JobSiteKind | null): Line[] {
  return text
    .slice(0, MAIL_CHARS)
    .split(/\r?\n/)
    .slice(0, MOST_LINES)
    .map((whole) => {
      const raw = whole.slice(0, MOST_IN_A_LINE);
      const urls = [...raw.matchAll(URL_IN)].map((match) => match[1] ?? match[2] ?? '');
      const links = site
        ? urls.flatMap((url) => linkOnSite(url.replace(/[).,;\]]+$/, ''), site) ?? [])
        : [];
      return {
        text: cleanLine(raw.replace(URL_IN, ' '))
          .slice(0, 400)
          .replace(/[:>\s]+$/, ''),
        link: links.find((link) => link.isJob) ?? links[0] ?? null,
      };
    });
}

/** Whose email it is: by where its links lead, and then by its name in the words. */
function siteIn(text: string): JobSiteKind | null {
  const votes = new Map<string, number>();
  for (const match of text.slice(0, MAIL_CHARS).matchAll(URL_IN)) {
    const site = siteAt(match[1] ?? match[2] ?? '');
    if (site) votes.set(site.key, (votes.get(site.key) ?? 0) + 1);
  }
  const [most] = [...votes].sort((a, b) => b[1] - a[1]);
  if (most) return siteOf(most[0]);
  return (
    SITES.find(({ name }) =>
      new RegExp(`(?<![\\p{L}\\d.])${name}(?![\\p{L}\\d])`, 'iu').test(text),
    ) ?? null
  );
}

/** "Tidewater Pay · Pune", "Tidewater Pay - Pune": the company and the place on one line. */
function parted(text: string): { company: string | null; place: string | null } {
  const parts = text
    .split(/\s+[·•|–-]\s+|\s*[·•|]\s*/)
    .map(cleanLine)
    .filter(Boolean);
  const places = parts.filter(isPlace);
  const others = parts.filter((part) => !isPlace(part) && !isNoise(part));
  if (parts.length > 1 && places.length > 0 && others.length > 0) {
    return { company: others[0] ?? null, place: places.join(', ') };
  }
  return isPlace(text) ? { company: null, place: text } : { company: text, place: null };
}

/** A title and what stands with it, in the order these emails use: company, then place. */
function jobOf(title: string, details: string[], url: string | null): MailJob | null {
  if (!isName(title, 160) || isPlace(title)) return null;
  let company: string | null = null;
  let place: string | null = null;
  for (const text of details) {
    if (isNoise(text) || BUTTON.test(text) || text === title) continue;
    const said = parted(text);
    if (company === null && said.company && isName(said.company, 120)) company = said.company;
    if (place === null && said.place) place = said.place;
    if (company !== null && place !== null) break;
  }
  return company === null ? null : { title, company, place: place ?? '', url };
}

const plain = (text: string) => text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** The address names another job than the words beside it: neither can be believed. */
function isMismatch(site: JobSiteKind, job: MailJob): boolean {
  if (!site.isNamedInLink || !job.url || !site.job.test(new URL(job.url).pathname)) return false;
  const path = new Set(plain(new URL(job.url).pathname));
  const said = plain(job.title).filter((word) => word.length > 2);
  return said.length > 0 && !said.some((word) => path.has(word));
}

/** Each run of lines with the same link is one job: its picture, its title, its button. */
function groupsOf(lines: Line[]) {
  const groups: { url: string; isJob: boolean; from: number; to: number }[] = [];
  lines.forEach(({ link, text }, at) => {
    if (!link || (!link.isJob && (BUTTON.test(text) || text === ''))) return;
    const last = groups.at(-1);
    if (last && last.url === link.url) last.to = at;
    else groups.push({ ...link, from: at, to: at });
  });
  // Where some addresses say they are jobs, those that do not say so are something else.
  const isSaid = groups.some((group) => group.isJob);
  return isSaid ? groups.filter((group) => group.isJob) : groups;
}

function jobsWithLinks(lines: Line[], site: JobSiteKind): { jobs: MailJob[]; skipped: number } {
  const groups = groupsOf(lines);
  const jobs: MailJob[] = [];
  let skipped = 0;
  groups.forEach((group, at) => {
    const own = lines
      .slice(group.from, group.to + 1)
      .filter(({ link }) => link?.url === group.url)
      .map(({ text }) => text)
      .filter((text) => text !== '' && !BUTTON.test(text) && !isNoise(text));
    let job: MailJob | null;
    if (own[0]) {
      const end = Math.min(groups[at + 1]?.from ?? lines.length, group.to + 14);
      const details = lines.slice(group.from + 1, end).map(({ text }) => text);
      job = jobOf(own[0], [...own.slice(1), ...details], group.url);
    } else {
      job = jobBefore(lines, groups[at - 1]?.to ?? -1, group.from, group.url);
    }
    if (!job || isMismatch(site, job)) skipped += 1;
    else jobs.push(job);
  });
  return { jobs, skipped };
}

/** The link is a button under the job: the words are the lines just above it. */
function jobBefore(lines: Line[], after: number, at: number, url: string): MailJob | null {
  const words: string[] = [];
  for (let place = at - 1; place > after && words.length < 8; place -= 1) {
    const text = lines[place]?.text ?? '';
    if (text === '') {
      if (words.length >= 2) break;
      continue;
    }
    if (/^[-–—_=*]{3,}$/.test(text)) break;
    if (!isNoise(text) && !BUTTON.test(text)) words.unshift(text);
  }
  return words[0] ? jobOf(words[0], words.slice(1), url) : null;
}

/** No link came with the text. Only a block with a company and a known place is a job then. */
function jobsWithoutLinks(lines: Line[]): MailJob[] {
  const blocks: string[][] = [[]];
  for (const { text } of lines) {
    if (text === '' || /^[-–—_=*]{3,}$/.test(text)) blocks.push([]);
    else if (!isNoise(text) && !BUTTON.test(text)) blocks.at(-1)!.push(text);
  }
  return blocks.flatMap((block) => {
    const [title, ...details] = block;
    const job = title && block.length <= 8 ? jobOf(title, details, null) : null;
    return job && job.place ? [job] : [];
  });
}

const NOT_SENT =
  /\b(?:not (?:been )?(?:submitted|sent|complete)|incomplete|finish|continue|complete) (?:your )?application|application (?:is|was) (?:not|incomplete)/i;
const RECEIVED: { pattern: RegExp; title?: number; company?: number }[] = [
  {
    pattern:
      /\bapplication (?:for|to) (?:the )?(?:(?:post|position|role|job) (?:of|as) )?(.+?)(?: (?:position|role|job|opening))? (?:at|with) (.+?) (?:has been|was|is|were) (?:successfully )?(?:received|submitted|sent)/i,
    title: 1,
    company: 2,
  },
  {
    pattern:
      /\b(?:successfully applied|you(?:’|'|ha)?ve (?:successfully )?applied|you applied) (?:to|for) (?:the )?(?:(?:post|position|role|job) (?:of|as) )?(.+?)(?: (?:position|role|job|opening))? (?:at|with) (.+?)[.!]?$/i,
    title: 1,
    company: 2,
  },
  {
    pattern:
      /\b(?:thank you|thanks) for (?:applying|your application) (?:to|for) (?:the )?(?:(?:post|position|role|job) (?:of|as) )?(.+?)(?: (?:position|role|job|opening))? (?:at|with) (.+?)[.!]?$/i,
    title: 1,
    company: 2,
  },
  {
    pattern: /\bapplication (?:was|has been) (?:successfully )?(?:sent|submitted) to (.+?)[.!]?$/i,
    company: 1,
  },
];
const RECEIPT_LINES = 60;

function receivedIn(lines: Line[]): Extract<MailRead, { kind: 'received' }>['job'] | null {
  const head = lines.slice(0, RECEIPT_LINES);
  if (head.some(({ text }) => NOT_SENT.test(text))) return null;
  for (const { pattern, title, company } of RECEIVED) {
    for (const [at, line] of head.entries()) {
      const found = line.text.length <= 300 ? pattern.exec(line.text) : null;
      const who = cleanLine(found?.[company ?? 0] ?? '');
      if (!found || !isName(who, 120)) continue;
      if (title !== undefined) {
        const what = cleanLine(found[title] ?? '');
        if (!isName(what, 160)) continue;
        return {
          title: what,
          company: who,
          url: head.find((each) => each.link?.isJob)?.link?.url ?? null,
        };
      }
      // The company is in the sentence, and the job stands under it, with the company again.
      const under = head.slice(at + 1).filter(({ text }) => text !== '' && !isNoise(text));
      const place = under.findIndex(
        ({ text }) => parted(text).company?.toLowerCase() === who.toLowerCase(),
      );
      const what = place > 0 ? under[place - 1] : undefined;
      if (what && isName(what.text, 160)) {
        const url = what.link?.isJob ? what.link.url : null;
        return { title: what.text, company: who, url };
      }
    }
  }
  return null;
}

/** What one email says. `siteKey`: whose it is, when that is known from its sender or was picked. */
export function readSiteMail(text: string, siteKey: string | null = null): MailRead {
  const site = (siteKey ? siteOf(siteKey) : null) ?? siteIn(text);
  if (!site) return { kind: 'nothing', site: null };
  const lines = linesOf(text, site);
  const received = receivedIn(lines);
  if (received) return { kind: 'received', site: site.key, job: received };
  const linked = jobsWithLinks(lines, site);
  const found =
    linked.jobs.length + linked.skipped > 0
      ? linked
      : { jobs: jobsWithoutLinks(lines), skipped: 0 };
  const seen = new Set<string>();
  const jobs = found.jobs.filter((job) => {
    const key = job.url ?? [job.title, job.company, job.place].join('|').toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
  if (jobs.length === 0) return { kind: 'nothing', site: site.key };
  return {
    kind: 'jobs',
    site: site.key,
    jobs: jobs.slice(0, MOST_JOBS),
    skipped: found.skipped + Math.max(0, jobs.length - MOST_JOBS),
  };
}
