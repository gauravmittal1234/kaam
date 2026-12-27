import { DEFAULT_FILTERS, OLD_POSTING_DAYS, type MatchFilters } from './types';

/** Words for the Matches screens. Plain functions: safe on the server and in the browser. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * A calendar day in India time, e.g. "26 Dec 2026". Written by hand so the server and
 * every browser produce the same characters.
 */
export function formatDay(date: Date): string {
  const india = new Date(date.getTime() + INDIA_OFFSET_MS);
  return `${india.getUTCDate()} ${MONTHS[india.getUTCMonth()]} ${india.getUTCFullYear()}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function postedAgo(postedAt: Date | null, now: Date): string {
  if (!postedAt) return 'No posting date given';
  const days = Math.floor((now.getTime() - postedAt.getTime()) / DAY_MS);
  if (days <= 0) return 'Posted today';
  if (days === 1) return 'Posted yesterday';
  if (days <= 60) return `Posted ${days} days ago`;
  return `Posted ${formatDay(postedAt)}`;
}

/** The same in a list, where there is little room: "6d ago". */
export function postedShort(postedAt: Date | null, now: Date): string | null {
  if (!postedAt) return null;
  const days = Math.floor((now.getTime() - postedAt.getTime()) / DAY_MS);
  if (days <= 0) return 'Today';
  return days <= 60 ? `${days}d ago` : formatDay(postedAt);
}

/** A reason in a few words, for a list. The whole sentence is on the page of the job. */
export function briefReason(text: string): string {
  const asks = /^The posting mentions (.+), which (?:is|are) not in your profile\.$/.exec(text);
  if (asks?.[1]) {
    const [first, ...rest] = asks[1].split(/, | and /);
    return `Also asks for ${first}${rest.length > 0 ? ` and ${rest.length} more` : ''}`;
  }
  const title = /^The title is close to (“.+?”)/.exec(text);
  if (title?.[1]) return `Close to ${title[1]}`;
  if (/^\w+ level, the same as /.test(text)) return `${text.split(' ')[0]} level, as you asked`;
  if (/^\w+ level, which is /.test(text)) {
    return text.replace(/, which is (\w+) the roles you asked for.*/, ', $1 what you asked for');
  }
  return text
    .replace(/^(Mentions \d+ of your skills): .*$/, '$1')
    .split('. ')[0]!
    .replace(/\.$/, '');
}

/** A posting that has been up so long that it may be filled. */
export const isOldPosting = (postedAt: Date | null, now: Date): boolean =>
  postedAt !== null && now.getTime() - postedAt.getTime() > OLD_POSTING_DAYS * DAY_MS;

/** Where a role is, from the Indian cities its postings name and whether it is remote. */
export function whereText(cities: string[], remote: 'india' | 'unclear' | null): string {
  const shown =
    cities.length > 4
      ? `${cities.slice(0, 3).join(', ')} and ${cities.length - 3} more`
      : cities.join(', ');
  if (remote === 'india') return shown ? `${shown} or remote in India` : 'Remote in India';
  if (shown) return shown;
  return remote === 'unclear' ? 'Remote, countries not stated' : 'India';
}

export type DescriptionBlock =
  { kind: 'paragraph'; text: string } | { kind: 'list'; items: string[] };

/**
 * A posting's plain text as paragraphs and bullet lists. The text is from outside and
 * stays text: whatever characters it holds are shown as they are, never run as markup.
 */
export function descriptionBlocks(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('•')) {
      const item = line.slice(1).trim();
      if (!item) continue;
      const last = blocks.at(-1);
      if (last?.kind === 'list') last.items.push(item);
      else blocks.push({ kind: 'list', items: [item] });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }
  return blocks;
}

/** The address-bar form of a set of filters; '' when everything is at its default. */
export function filtersToQuery(filters: MatchFilters, change: Partial<MatchFilters> = {}): string {
  const next = { ...filters, ...change };
  const query = new URLSearchParams();
  if (next.view !== DEFAULT_FILTERS.view) query.set('view', next.view);
  if (next.sort !== DEFAULT_FILTERS.sort) query.set('sort', next.sort);
  if (next.search) query.set('q', next.search);
  if (next.city) query.set('city', next.city);
  if (next.remoteOnly) query.set('remote', '1');
  if (next.engagement) query.set('work', next.engagement);
  if (next.fundingStage) query.set('stage', next.fundingStage);
  if (next.companySize) query.set('size', next.companySize);
  if (next.industry) query.set('industry', next.industry);
  if (next.postedWithinDays) query.set('posted', String(next.postedWithinDays));
  if (next.page > 1) query.set('page', String(next.page));
  const text = query.toString();
  return text ? `?${text}` : '';
}
