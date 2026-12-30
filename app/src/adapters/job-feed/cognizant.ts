import { JobFeedError, type FeedResult, type FeedRole } from '@/ports/job-feed';
import {
  fairShare,
  Grouper,
  jobHash,
  MOST_PER_EMPLOYER,
  OLDEST_DAYS,
  placeList,
  unshouted,
} from './giants';
import { decodeEntities, htmlToText } from './html-to-text';
import { fetchText, type FetchFeedOptions } from './http';
import { employmentType, httpsUrl, invalid, LIMITS, oneLine, title, toDate } from './shared';

/**
 * Cognizant's own careers site: the feed it offers under "Subscribe to RSS".
 * GET https://careers.cognizant.com/india-en/jobs/xml/?rss=true
 *
 * Checked 31 Dec 2026: 10 MB, one answer, all 1,846 jobs of the world with their texts, 386 of
 * them in India. Its sitemap names no country, so it would cost a request for every job.
 * `lastactivitydate` is within the month for every job, however old: it says nothing about
 * anybody having looked at the posting, so only `date` counts.
 */

export const COGNIZANT_BOARD = 'careers.cognizant.com';
/** See `jobHash`. */
const RULES = 1;
const TIMEOUT_MS = 2 * 60 * 1000;
const DAY_MS = 86_400_000;

const inside = (job: string, tag: string): string => {
  const raw = new RegExp(`<${tag}>([^]*?)</${tag}>`).exec(job)?.[1]?.trim() ?? '';
  return (raw.startsWith('<![CDATA[') ? raw.slice(9, -3) : decodeEntities(raw)).trim();
};

interface Extra {
  category: string | null;
  type: string | null;
  isRemote: boolean;
}

export async function readCognizant(
  boardToken: string,
  options: FetchFeedOptions & {
    known?: ReadonlyMap<string, string>;
    most?: number;
    now?: Date;
  } = {},
): Promise<FeedResult> {
  if (boardToken !== COGNIZANT_BOARD) {
    throw new JobFeedError('rejected', 'That is not Cognizant’s careers site.');
  }
  const { known, most = MOST_PER_EMPLOYER, now = new Date(), ...http } = options;
  const oldest = new Date(now.getTime() - OLDEST_DAYS * DAY_MS);
  const xml = await fetchText(`https://${COGNIZANT_BOARD}/india-en/jobs/xml/?rss=true`, {
    timeoutMs: TIMEOUT_MS,
    retries: 1,
    ...http,
    stamp: null,
  });
  // Half a feed, or another page: nothing may be taken for gone.
  if (!/<source>/.test(xml.slice(0, 2000)) || !/<\/source>\s*$/.test(xml)) {
    throw invalid('Cognizant');
  }

  const grouper = new Grouper(known);
  const extras = new Map<string, Extra>();
  const seen = new Set<string>();
  const skippedIds: string[] = [];
  let skipped = 0;
  for (const [, job = ''] of xml.matchAll(/<job>([^]*?)<\/job>/g)) {
    if (inside(job, 'country').toLowerCase() !== 'india') continue;
    const id = inside(job, 'requisitionid');
    if (seen.has(id)) continue;
    const name = title.safeParse(inside(job, 'title'));
    const url = httpsUrl.safeParse(inside(job, 'url'));
    const text = htmlToText(inside(job, 'description'));
    const isOurs = url.success && new URL(url.data).host === COGNIZANT_BOARD;
    if (!/^\w{1,40}$/.test(id) || !name.success || !isOurs || !text) {
      skipped += 1;
      if (id && id.length <= LIMITS.externalId) skippedIds.push(id);
      continue;
    }
    seen.add(id);
    const postedAt = toDate(inside(job, 'date'));
    if (postedAt && postedAt < oldest) continue;
    extras.set(id, {
      category: oneLine(inside(job, 'category')).slice(0, LIMITS.department) || null,
      type: employmentType(inside(job, 'jobtype')),
      isRemote: /fully remote/i.test(inside(job, 'remotetype')),
    });
    const town = oneLine(inside(job, 'city'));
    const place = town ? `${unshouted(town)}, India` : null;
    grouper.add({ id, title: name.data, place, url: url.data, postedAt, text });
  }

  const roles: FeedRole[] = [];
  const unchangedIds: string[] = [];
  for (const job of fairShare(grouper.jobs(), most, known)) {
    const hash = jobHash(RULES, job, job.text ?? '');
    if (known?.get(job.id) === hash) {
      unchangedIds.push(job.id);
      continue;
    }
    const extra = extras.get(job.id);
    roles.push({
      externalId: job.id,
      title: job.title,
      ...placeList(job, 'India'),
      countryCode: 'IN',
      isRemote: extra?.isRemote ? true : null,
      department: extra?.category ?? null,
      employmentType: extra?.type ?? null,
      descriptionText: job.text ?? '',
      applyUrl: job.url,
      postedAt: job.postedAt ?? null,
      updatedAt: null,
      pay: null,
      listHash: hash,
    });
  }
  return { roles, skipped, skippedIds, unchangedIds, onBoard: seen.size + skipped };
}
