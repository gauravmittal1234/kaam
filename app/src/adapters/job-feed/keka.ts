import { z } from 'zod';
import { JobFeedError, type FeedPay, type FeedResult, type FeedRole } from '@/ports/job-feed';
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
import { fetchFeedJson, realSleep, type FetchFeedOptions } from './http';
import { idOf, invalid, LIMITS, oneLine, pay, shortText, title, toDate } from './shared';

/**
 * Careers pages of employers who run their staff office on Keka: mostly Indian, small and middle.
 * GET https://{employer}.keka.com/careers/api/embedjobs/default/active/{portal}
 * The board is written `{employer}_{portal}`; the portal's number stands in the employer's
 * careers page. With it a read is one request.
 *
 * Checked 31 Dec 2026: one answer holds every job with its text. All employers share one house,
 * which has answered 429 to twenty quick readers, so there is a pause before each.
 */

const BOARD =
  /^([a-z0-9][a-z0-9-]{0,60})_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
/** See `jobHash`. */
const RULES = 2;
export const KEKA_PAUSE_MS = 10_000;
const DAY_MS = 86_400_000;

const words = z.string().nullish();
const figure = z.number().nullish();
const listed = z.object({
  id: z.number().int().positive().transform(String),
  title: z.string().transform(decodeEntities).pipe(title),
  description: words,
  departmentName: shortText(LIMITS.department),
  publishedOn: words,
  jobLocations: z.array(z.object({ name: words, city: words, countryCode: words })).nullish(),
  salaryRange: z
    .object({ minimum: figure, maximum: figure, currency: words })
    .nullish()
    .catch(null),
});

/** Some firms write 4 for 4 lakh, and some 1 for nothing. No pay is that small, so it is not shown. */
const inFull = (amount: number | null | undefined) => (amount && amount >= 1000 ? amount : null);

interface Extra {
  department: string | null;
  pay: FeedPay | null;
}

export async function readKekaBoard(
  boardToken: string,
  options: FetchFeedOptions & {
    known?: ReadonlyMap<string, string>;
    most?: number;
    now?: Date;
  } = {},
): Promise<FeedResult> {
  const [, employer, portal] = BOARD.exec(boardToken) ?? [];
  if (!employer || !portal) throw new JobFeedError('rejected', 'That is not a Keka board.');
  const { known, most = MOST_PER_EMPLOYER, now = new Date(), stamp: _, ...http } = options;
  const oldest = new Date(now.getTime() - OLDEST_DAYS * DAY_MS);
  const site = `https://${employer.toLowerCase()}.keka.com/careers`;
  await (options.sleep ?? realSleep)(KEKA_PAUSE_MS);
  const body = await fetchFeedJson(`${site}/api/embedjobs/default/active/${portal}`, http);
  if (!Array.isArray(body)) throw invalid('Keka');

  const grouper = new Grouper(known);
  const extras = new Map<string, Extra>();
  /** The postings that name a place in India. */
  const inIndia = new Set<string>();
  const skippedIds: string[] = [];
  let skipped = 0;
  let onBoard = 0;
  for (const item of body as unknown[]) {
    const parsed = listed.safeParse(item);
    const text = parsed.success ? htmlToText(parsed.data.description ?? '') : '';
    if (!parsed.success || !text) {
      skipped += 1;
      const id = idOf(item);
      if (id) skippedIds.push(id);
      continue;
    }
    const job = parsed.data;
    if (extras.has(job.id)) continue;
    const places = job.jobLocations ?? [];
    // Some name a town and no country. Whether that is in India is seen from the town, later.
    const near = places.filter((each) => !each.countryCode || each.countryCode === 'IN');
    if (places.length > 0 && near.length === 0) continue;
    onBoard += 1;
    const postedAt = toDate(job.publishedOn);
    if (postedAt && postedAt < oldest) continue;
    if (near.some((each) => each.countryCode === 'IN')) inIndia.add(job.id);
    extras.set(job.id, {
      department: job.departmentName,
      pay: pay({
        min: inFull(job.salaryRange?.minimum),
        max: inFull(job.salaryRange?.maximum),
        currency: job.salaryRange?.currency,
        // A number stands for the period, and nothing says what the numbers mean.
        interval: 'unstated',
      }),
    });
    const towns = near.flatMap(({ city, name, countryCode }) => {
      const town = unshouted(oneLine(city || name || ''));
      return town ? [countryCode ? `${town}, India` : town] : [];
    });
    for (const place of towns.length > 0 ? new Set(towns) : [null]) {
      const url = `${site}/jobdetails/${job.id}`;
      grouper.add({ id: job.id, title: job.title, place, url, postedAt, text });
    }
  }

  const roles: FeedRole[] = [];
  const unchangedIds: string[] = [];
  for (const job of fairShare(grouper.jobs(), most, known)) {
    const extra = extras.get(job.id);
    const hash = jobHash(RULES, job, JSON.stringify([job.text, extra]));
    if (known?.get(job.id) === hash) {
      unchangedIds.push(job.id);
      continue;
    }
    const isInIndia = [job, ...job.places.values()].some(({ id }) => inIndia.has(id));
    roles.push({
      externalId: job.id,
      title: job.title,
      ...(job.places.size > 0 || isInIndia ? placeList(job, 'India') : { locations: [] }),
      countryCode: isInIndia ? 'IN' : null,
      isRemote: null,
      department: extra?.department ?? null,
      employmentType: null,
      descriptionText: job.text ?? '',
      applyUrl: job.url,
      postedAt: job.postedAt ?? null,
      updatedAt: null,
      pay: extra?.pay ?? null,
      listHash: hash,
    });
  }
  return { roles, skipped, skippedIds, unchangedIds, onBoard };
}
