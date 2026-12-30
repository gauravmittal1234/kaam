import { JobFeedError, type FeedResult, type FeedRole } from '@/ports/job-feed';
import { decodeEntities, htmlToText } from './html-to-text';
import { fairShare, Grouper, jobHash, MOST_PER_EMPLOYER, placeList } from './giants';
import { assertNotAWall, fetchPieces, type FetchFeedOptions } from './http';
import { httpsUrl, invalid, LIMITS, title } from './shared';

/**
 * SAP SuccessFactors career sites: one feed with every job and its text.
 * GET https://{careers host}/sitemal.xml (the name is theirs, and it is spelled like that).
 *
 * Checked 31 Dec 2026. A large employer's feed is 10 MB on the way and 77 MB unpacked, so it is
 * read piece by piece and only the jobs in India are kept. It names no day of posting, and its
 * closing day is always a month from today, so neither is told. The country is a part of
 * the place: "Pune, IND-27, IN, 411005", or "IN" alone.
 */

const HOST = /^(?=.{4,100}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,20}$/i;
/** See `jobHash`. */
const RULES = 1;
const MAX_BYTES = 200 * 1024 * 1024;
const TIMEOUT_MS = 8 * 60 * 1000;
/** One job, with its markup. The longest seen was 131,000 characters. */
const MAX_ITEM = 2_000_000;
/** All the text kept while reading: about twice the largest feed seen. */
const MAX_KEPT_CHARS = 80_000_000;
/** Of one job. */
const MAX_TEXT = 15_000;

interface Item {
  id: string;
  title: string;
  url: string;
  place: string;
  html: string;
}

const inside = (item: string, tag: string): string | null => {
  const from = item.indexOf(`<${tag}`);
  const start = from < 0 ? -1 : item.indexOf('>', from) + 1;
  const end = start < 1 ? -1 : item.indexOf(`</${tag}>`, start);
  if (end < 0) return null;
  const raw = item.slice(start, end).trim();
  return raw.startsWith('<![CDATA[') ? raw.slice(9, raw.lastIndexOf(']]>')) : decodeEntities(raw);
};

function readItem(item: string): Item | null {
  const id = inside(item, 'g:id')?.trim();
  const url = httpsUrl.safeParse(inside(item, 'link'));
  const name = title.safeParse(inside(item, 'title'));
  const place = inside(item, 'g:location')?.trim();
  const html = inside(item, 'description');
  if (!id || id.length > LIMITS.externalId || !url.success || !name.success) return null;
  return place && html !== null ? { id, title: name.data, url: url.data, place, html } : null;
}

/**
 * The last part of a place that is two capitals, before a postcode or nothing. Some sites write
 * "India" out; other countries written out are of no use here.
 */
export function readPlace(place: string): { country: string | null; city: string | null } {
  const parts = place.split(',').map((part) => part.trim());
  const at = parts.findLastIndex((part) => /^[A-Z]{2}$/.test(part) || /^india$/i.test(part));
  const country = parts[at]?.toLowerCase() === 'india' ? 'IN' : (parts[at] ?? null);
  // "IND-29" is a state's code.
  const [city = ''] = parts.slice(0, Math.max(0, at)).filter((part) => !/^[A-Z]{2,3}-/.test(part));
  return { country, city: city || null };
}

/** Cuts the feed into its jobs as it comes, holding one job at a time. */
export class ItemReader {
  private rest = '';
  private start = '';
  count = 0;
  isWhole = false;

  constructor(private readonly onItem: (item: string) => void) {}

  take(text: string): void {
    if (this.start.length < 2000) this.start += text.slice(0, 2000);
    this.rest += text;
    for (;;) {
      const from = this.rest.indexOf('<item>');
      const to = from < 0 ? -1 : this.rest.indexOf('</item>', from);
      if (to < 0) break;
      this.count += 1;
      this.onItem(this.rest.slice(from + 6, to));
      this.rest = this.rest.slice(to + 7);
    }
    if (this.rest.includes('</channel>')) this.isWhole = true;
    if (this.rest.length > MAX_ITEM) throw invalid('SuccessFactors');
  }

  /** The end was there, and it was a feed. */
  finish(): void {
    assertNotAWall(this.start);
    if (!this.isWhole || !/<(?:rss|channel)\b/.test(this.start)) throw invalid('SuccessFactors');
  }
}

const cleanText = (html: string) =>
  // Their form writes "null" where nothing was filled in.
  htmlToText(decodeEntities(html), { maxChars: MAX_TEXT })
    .split('\n')
    .filter((line) => line.trim() !== 'null')
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** "Developer (Pune, IND-27, IN, 411005)": the place is said elsewhere. */
const cleanTitle = (item: Item) => {
  const tail = `(${item.place})`;
  return (item.title.endsWith(tail) ? item.title.slice(0, -tail.length) : item.title).trim();
};

export async function readSuccessFactorsSite(
  boardToken: string,
  options: FetchFeedOptions & { known?: ReadonlyMap<string, string>; most?: number } = {},
): Promise<FeedResult> {
  if (!HOST.test(boardToken)) {
    throw new JobFeedError('rejected', 'That is not a careers site.');
  }
  const { known, most = MOST_PER_EMPLOYER, ...http } = options;
  const read = await fetchPieces(
    `https://${boardToken.toLowerCase()}/sitemal.xml`,
    { maxBytes: MAX_BYTES, timeoutMs: TIMEOUT_MS, retries: 1, ...http, stamp: null },
    () => {
      const grouper = new Grouper(known);
      const seen = new Set<string>();
      const skippedIds: string[] = [];
      let skipped = 0;
      let chars = 0;
      const items = new ItemReader((raw) => {
        const item = readItem(raw);
        if (!item) {
          skipped += 1;
          const id = inside(raw, 'g:id')?.trim();
          if (id && id.length <= LIMITS.externalId) skippedIds.push(id);
          return;
        }
        const { country, city } = readPlace(item.place);
        if (country !== 'IN' || seen.has(item.id)) return;
        seen.add(item.id);
        const text = cleanText(item.html);
        const name = cleanTitle(item);
        if (!text || !name) {
          skipped += 1;
          skippedIds.push(item.id);
          return;
        }
        chars += text.length;
        if (chars > MAX_KEPT_CHARS) throw invalid('SuccessFactors');
        const place = city ? `${city}, India` : null;
        grouper.add({ id: item.id, title: name, place, url: item.url, text });
      });
      return {
        take: (text: string) => items.take(text),
        finish: () => {
          items.finish();
          return { grouper, skipped, skippedIds, onBoard: seen.size };
        },
      };
    },
  );
  const { grouper, skipped, skippedIds, onBoard } = read.finish();
  const roles: FeedRole[] = [];
  const unchangedIds: string[] = [];
  for (const job of fairShare(grouper.jobs(), most, known)) {
    const hash = jobHash(RULES, job, job.text ?? '');
    if (known?.get(job.id) === hash) {
      unchangedIds.push(job.id);
      continue;
    }
    roles.push({
      externalId: job.id,
      title: job.title,
      ...placeList(job, 'India'),
      countryCode: 'IN',
      isRemote: null,
      department: null,
      employmentType: null,
      descriptionText: job.text ?? '',
      applyUrl: job.url,
      postedAt: null,
      updatedAt: null,
      pay: null,
      listHash: hash,
    });
  }
  return { roles, skipped, skippedIds, unchangedIds, onBoard };
}
