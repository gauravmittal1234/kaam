import { z } from 'zod';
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
import { htmlToText } from './html-to-text';
import { fetchFeedJson, realSleep, type FetchFeedOptions } from './http';
import { REQUEST_PAUSE_MS } from './paged';
import { employmentType, invalid, LIMITS, oneLine, shortText, title, toDate } from './shared';

/**
 * Amazon's own careers site.
 * GET https://www.amazon.jobs/en/search.json?normalized_country_code[]=IND&result_limit=100&offset=0&sort=recent
 *
 * Checked 31 Dec 2026: 1,975 jobs in India, 100 a page, each with its whole text. A posting says
 * when it was put up and, in words, how long ago it was last changed.
 */

export const AMAZON_BOARD = 'www.amazon.jobs';
/** See `jobHash`. */
const RULES = 1;
const PAGE = 100;
/** Three times what was seen. */
const MAX_PAGES = 60;
const DAY_MS = 86_400_000;

const page = z.object({ hits: z.number().int().min(0), jobs: z.array(z.unknown()) });
const words = z.string().nullish();
const listed = z.object({
  id_icims: z.string().regex(/^\w{1,40}$/),
  job_path: z
    .string()
    .max(500)
    .regex(/^\/en\/jobs\/[\w%/.-]+$/),
  title,
  description: words,
  basic_qualifications: words,
  preferred_qualifications: words,
  job_category: shortText(LIMITS.department),
  job_schedule_type: words,
  posted_date: words,
  updated_time: words,
  /** Each one is JSON inside a string. */
  locations: z.array(z.string()),
});
const location = z.object({
  countryIso2a: words,
  normalizedCityName: words,
  type: words,
});

const UNIT_DAYS = { minute: 0, hour: 0, day: 1, month: 30, year: 365 } as const;
/** "about 2 months" is 60. Null: it does not say. */
export function daysSince(raw: string | null | undefined): number | null {
  const [, count, unit] = /(\d+)\s+(minute|hour|day|month|year)s?\b/.exec(raw ?? '') ?? [];
  if (count && unit) return Number(count) * UNIT_DAYS[unit as keyof typeof UNIT_DAYS];
  return /less than a minute/.test(raw ?? '') ? 0 : null;
}

interface Extra {
  category: string | null;
  schedule: string | null;
  isRemote: boolean;
}

export async function readAmazon(
  boardToken: string,
  options: FetchFeedOptions & {
    known?: ReadonlyMap<string, string>;
    most?: number;
    now?: Date;
  } = {},
): Promise<FeedResult> {
  if (boardToken !== AMAZON_BOARD) {
    throw new JobFeedError('rejected', 'That is not Amazon’s careers site.');
  }
  const { known, most = MOST_PER_EMPLOYER, now = new Date(), stamp: _, ...http } = options;
  const sleep = options.sleep ?? realSleep;
  const oldest = new Date(now.getTime() - OLDEST_DAYS * DAY_MS);

  const grouper = new Grouper(known);
  const extras = new Map<string, Extra>();
  const seen = new Set<string>();
  const skippedIds: string[] = [];
  let skipped = 0;
  let onBoard = 0;
  let listedInAll = 0;

  for (let at = 0; at < MAX_PAGES; at += 1) {
    if (at > 0) await sleep(REQUEST_PAUSE_MS);
    const got = page.safeParse(
      await fetchFeedJson(
        `https://${AMAZON_BOARD}/en/search.json?normalized_country_code%5B%5D=IND&result_limit=${PAGE}&offset=${at * PAGE}&sort=recent`,
        http,
      ),
    );
    if (!got.success) throw invalid('Amazon');
    onBoard = got.data.hits;
    listedInAll += got.data.jobs.length;
    for (const item of got.data.jobs) {
      const parsed = listed.safeParse(item);
      if (!parsed.success) {
        skipped += 1;
        const id = (item as { id_icims?: unknown } | null)?.id_icims;
        if (typeof id === 'string' && id.length <= LIMITS.externalId) skippedIds.push(id);
        continue;
      }
      const job = parsed.data;
      if (seen.has(job.id_icims)) continue;
      seen.add(job.id_icims);
      // "December 20, 2026", wherever this runs.
      const postedAt = toDate(job.posted_date && `${job.posted_date} UTC`);
      const isOld = postedAt !== null && postedAt < oldest;
      if (isOld && (daysSince(job.updated_time) ?? Infinity) > OLDEST_DAYS) continue;
      const places = job.locations.map(readLocation).filter((each) => each?.countryIso2a === 'IN');
      if (places.length === 0) continue;
      const text = [
        ['', job.description],
        ['Basic qualifications', job.basic_qualifications],
        ['Preferred qualifications', job.preferred_qualifications],
      ]
        .flatMap(([name, html]) => {
          const plain = htmlToText(html ?? '');
          return plain ? [name ? `${name}\n${plain}` : plain] : [];
        })
        .join('\n\n');
      if (!text) {
        skipped += 1;
        skippedIds.push(job.id_icims);
        continue;
      }
      extras.set(job.id_icims, {
        category: job.job_category,
        schedule: employmentType(job.job_schedule_type),
        isRemote: places.every((each) => each?.type === 'VIRTUAL'),
      });
      const towns = places.flatMap((each) => {
        const town = oneLine(each?.normalizedCityName ?? '').replace(/\s*-\s*Virtual$/i, '');
        return town && !/^virtual$/i.test(town) ? [`${unshouted(town)}, India`] : [];
      });
      for (const place of towns.length > 0 ? new Set(towns) : [null]) {
        grouper.add({
          id: job.id_icims,
          title: job.title,
          place,
          url: `https://${AMAZON_BOARD}${job.job_path}`,
          postedAt,
          text,
        });
      }
    }
    if (got.data.jobs.length === 0 || listedInAll >= onBoard) break;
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
      employmentType: extra?.schedule ?? null,
      descriptionText: job.text ?? '',
      applyUrl: job.url,
      postedAt: job.postedAt ?? null,
      updatedAt: null,
      pay: null,
      listHash: hash,
    });
  }
  // The list moves while it is read. One that came up short says nothing about what is gone.
  const isIncomplete = seen.size + skipped < onBoard;
  return { roles, skipped, skippedIds, unchangedIds, isIncomplete, onBoard };
}

function readLocation(raw: string): z.output<typeof location> | null {
  try {
    return location.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
