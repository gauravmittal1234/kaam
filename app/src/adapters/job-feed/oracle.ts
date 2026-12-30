import { z } from 'zod';
import { JobFeedError, type FeedResult, type FeedRole } from '@/ports/job-feed';
import { fairShare, Grouper, jobHash, MOST_PER_EMPLOYER, OLDEST_DAYS, placeList } from './giants';
import type { GiantJob } from './giants';
import { htmlToText } from './html-to-text';
import { fetchFeedJson, realSleep, type FetchFeedOptions } from './http';
import { MAX_DETAILS, REQUEST_PAUSE_MS } from './paged';
import { cleanLocations, employmentType, invalid, LIMITS, oneLine, title, toDate } from './shared';

/**
 * Oracle Recruiting career sites.
 * GET https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?...finder=findReqs;...
 * GET https://{host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?...finder=ById;...
 * The board is written `{host}_{site}`, for example `example.fa.em2.oraclecloud.com_CX_1`.
 *
 * Checked 31 Dec 2026. The list comes newest first, 200 at a time, so reading stops at the first
 * page that is all too old. It never gives more than 10,000: when that is not enough, it is asked
 * again for each place it names. The list has no texts. Which jobs are taken is decided from the
 * list alone, and only those cost a request more.
 */

const BOARD = /^([a-z0-9][a-z0-9.-]{0,75}\.oraclecloud\.com)_([A-Za-z0-9_]{1,20})$/i;
/** See `jobHash`. */
const RULES = 1;
const PAGE = 200;
/** Theirs: from here on every page is empty. */
const FURTHEST = 10_000;
/** In all, over every place. */
const MAX_PAGES = 150;
const GIVE_UP_AFTER = 5;
const DAY_MS = 86_400_000;

const place = z.object({
  Id: z.union([z.number(), z.string()]).transform(String),
  Name: z.string(),
  TotalCount: z.number().int(),
});
const page = z.object({
  items: z
    .array(
      z.object({
        TotalJobsCount: z.number().int().min(0),
        requisitionList: z.array(z.unknown()),
        locationsFacet: z.array(z.unknown()).nullish(),
      }),
    )
    .min(1),
});
const listed = z.object({
  Id: z.union([z.number(), z.string()]).transform(String).pipe(z.string().min(1).max(100)),
  Title: title,
  PostedDate: z.string().nullish(),
  PrimaryLocation: z.string().nullish(),
  PrimaryLocationCountry: z.string().nullish(),
  secondaryLocations: z
    .array(z.object({ Name: z.string().nullish(), CountryCode: z.string().nullish() }))
    .nullish()
    .catch(null),
});
type Listed = z.output<typeof listed>;

const words = z.string().nullish();
const detail = z.object({
  items: z
    .array(
      z.object({
        Id: z.union([z.number(), z.string()]).transform(String),
        Category: words,
        JobSchedule: words,
        WorkplaceTypeCode: words,
        ExternalDescriptionStr: words,
        ExternalQualificationsStr: words,
        ExternalResponsibilitiesStr: words,
      }),
    )
    .min(1),
});

/**
 * "Branch Manager_BRANCH BANKING_0125__1009764": some banks put the team and their own numbers
 * into the title. The first part is the job.
 */
export function splitTitle(raw: string): { title: string; team: string | null } {
  if (!/[a-z)]\s*_/i.test(raw)) return { title: raw, team: null };
  const [first = '', ...rest] = raw.split('_').map((part) => part.trim());
  if (first.length < 3) return { title: raw, team: null };
  const team = rest.find((part) => /[a-z]{4}/i.test(part)) ?? null;
  return { title: first, team: team && team.toLowerCase() };
}

/** "PUNE, MAHARASHTRA, India" is "Pune, India"; "Maharashtra, India" says no town. */
const townOf = (name: string | null | undefined): string | null => {
  const parts = oneLine(name ?? '')
    .split(',')
    .map((part) => part.trim());
  const [town] = parts;
  if (parts.length < 3 || !town) return null;
  const isShouted = town === town.toUpperCase();
  const written = isShouted
    ? town.toLowerCase().replace(/(?<![\p{L}])\p{L}/gu, (letter) => letter.toUpperCase())
    : town;
  return `${written}, India`;
};

const isIndia = (job: Listed) =>
  job.PrimaryLocationCountry === 'IN' ||
  Boolean(job.secondaryLocations?.some((each) => each.CountryCode === 'IN'));

export async function readOracleSite(
  boardToken: string,
  options: FetchFeedOptions & {
    known?: ReadonlyMap<string, string>;
    most?: number;
    maxDetails?: number;
    now?: Date;
  } = {},
): Promise<FeedResult> {
  const [, host, site] = BOARD.exec(boardToken) ?? [];
  if (!host || !site) throw new JobFeedError('rejected', 'That is not a careers site.');
  const {
    known,
    most = MOST_PER_EMPLOYER,
    maxDetails = MAX_DETAILS,
    now = new Date(),
    stamp: _,
    ...http
  } = options;
  const sleep = options.sleep ?? realSleep;
  const api = `https://${host.toLowerCase()}/hcmRestApi/resources/latest`;
  const jobUrl = (id: string) =>
    `https://${host.toLowerCase()}/hcmUI/CandidateExperience/en/sites/${site}/job/${encodeURIComponent(id)}`;
  const oldest = new Date(now.getTime() - OLDEST_DAYS * DAY_MS);

  const grouper = new Grouper(known);
  const seen = new Set<string>();
  const skippedIds: string[] = [];
  let skipped = 0;
  let pages = 0;
  let isIncomplete = false;

  const readPage = async (offset: number, placeId: string | null) => {
    if (pages > 0) await sleep(REQUEST_PAUSE_MS);
    pages += 1;
    const finder = [
      `findReqs;siteNumber=${site}`,
      'facetsList=LOCATIONS',
      ...(placeId ? [`selectedLocationsFacet=${encodeURIComponent(placeId)}`] : []),
      `limit=${PAGE}`,
      `offset=${offset}`,
      'sortBy=POSTING_DATES_DESC',
    ].join(',');
    const body = await fetchFeedJson(
      `${api}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations,locationsFacet&finder=${finder}`,
      http,
    );
    const parsed = page.safeParse(body);
    if (!parsed.success || !parsed.data.items[0]) throw invalid('Oracle');
    return parsed.data.items[0];
  };

  /** Reads down to the first page that is all too old. False: there was more than it gives. */
  const readDown = async (placeId: string | null, first?: Awaited<ReturnType<typeof readPage>>) => {
    let total = 0;
    for (let offset = 0; offset < FURTHEST; offset += PAGE) {
      if (pages >= MAX_PAGES) {
        isIncomplete = true;
        return { isWhole: true, total };
      }
      const got = offset === 0 && first ? first : await readPage(offset, placeId);
      if (offset === 0) total = got.TotalJobsCount;
      let isAllOld = got.requisitionList.length > 0;
      for (const item of got.requisitionList) {
        const parsed = listed.safeParse(item);
        if (!parsed.success) {
          skipped += 1;
          const id = (item as { Id?: unknown } | null)?.Id;
          if (typeof id === 'string' && id.length <= LIMITS.externalId) skippedIds.push(id);
          continue;
        }
        const job = parsed.data;
        const postedAt = toDate(job.PostedDate);
        if (postedAt && postedAt < oldest) continue;
        isAllOld = false;
        if (seen.has(job.Id) || !isIndia(job)) continue;
        seen.add(job.Id);
        const name = splitTitle(job.Title);
        const towns = [
          ...(job.PrimaryLocationCountry === 'IN' ? [townOf(job.PrimaryLocation)] : []),
          ...(job.secondaryLocations ?? [])
            .filter((each) => each.CountryCode === 'IN')
            .map((each) => townOf(each.Name)),
        ].filter((town) => town !== null);
        for (const town of towns.length > 0 ? new Set(towns) : [null]) {
          grouper.add({ id: job.Id, ...name, place: town, url: jobUrl(job.Id), postedAt });
        }
      }
      if (isAllOld || offset + PAGE >= total) return { isWhole: true, total };
      // Fewer than they said, and not the end: half a list says nothing about what is gone.
      if (got.requisitionList.length === 0) {
        isIncomplete = true;
        return { isWhole: true, total };
      }
    }
    return { isWhole: false, total };
  };

  const front = await readPage(0, null);
  const places = (front.locationsFacet ?? []).flatMap((each) => place.safeParse(each).data ?? []);
  const india = places.find((each) => each.Name.trim() === 'India');
  // A worldwide employer that names India is asked for India alone.
  const isWorldwide = india !== undefined && india.TotalCount < front.TotalJobsCount;
  const all = isWorldwide ? await readDown(india.Id) : await readDown(null, front);
  const onBoard = all.total;
  if (!all.isWhole) {
    // Only the largest places are named, so a small one's older jobs may still be missed.
    isIncomplete = true;
    for (const each of places) if (/, India$/.test(each.Name)) await readDown(each.Id);
  }

  const roles: FeedRole[] = [];
  const unchangedIds: string[] = [];
  const pendingIds: string[] = [];
  let isCutShort = false;
  let asked = 0;
  let unreadInARow = 0;
  for (const job of fairShare(grouper.jobs(), most, known)) {
    const hash = jobHash(RULES, job, null);
    if (known?.get(job.id) === hash) {
      unchangedIds.push(job.id);
      continue;
    }
    if (isCutShort || asked >= maxDetails) {
      pendingIds.push(job.id);
      continue;
    }
    await sleep(REQUEST_PAUSE_MS);
    asked += 1;
    try {
      const body = await fetchFeedJson(
        `${api}/recruitingCEJobRequisitionDetails?onlyData=true&finder=ById;Id=%22${encodeURIComponent(job.id)}%22,siteNumber=${site}`,
        http,
      );
      const parsed = detail.safeParse(body);
      const found = parsed.success ? parsed.data.items[0] : undefined;
      const role = found?.Id === job.id ? toRole(job, found, hash) : null;
      if (role) {
        roles.push(role);
        unreadInARow = 0;
        continue;
      }
      skipped += 1;
      skippedIds.push(job.id);
      unreadInARow += 1;
      if (unreadInARow >= GIVE_UP_AFTER) isCutShort = true;
    } catch (error) {
      if (!(error instanceof JobFeedError)) throw error;
      if (error.kind === 'refused') throw error;
      if (error.kind === 'not_found') continue;
      isCutShort = true;
      pendingIds.push(job.id);
    }
  }
  return {
    roles,
    skipped,
    skippedIds,
    unchangedIds,
    pendingIds,
    isCutShort,
    isIncomplete,
    onBoard,
  };
}

function toRole(
  job: GiantJob,
  found: z.output<typeof detail>['items'][number],
  hash: string,
): FeedRole | null {
  const parts = [
    ['', found.ExternalDescriptionStr],
    ['Responsibilities', found.ExternalResponsibilitiesStr],
    ['Qualifications', found.ExternalQualificationsStr],
  ] as const;
  const texts = parts.flatMap(([name, html]) => {
    // Some write plain lines, others markup.
    const text = htmlToText((html ?? '').replace(/\r?\n/g, '<br>'));
    return text ? [name ? `${name}\n${text}` : text] : [];
  });
  if (texts.length === 0) return null;
  const { locations, placeLinks } = placeList(job, 'India');
  return {
    externalId: job.id,
    title: job.title,
    locations: cleanLocations(locations),
    ...(placeLinks ? { placeLinks } : {}),
    countryCode: 'IN',
    isRemote: found.WorkplaceTypeCode === 'ORA_REMOTE' ? true : null,
    department: oneLine(found.Category ?? '').slice(0, LIMITS.department) || null,
    employmentType: employmentType(found.JobSchedule),
    descriptionText: [...new Set(texts)].join('\n\n'),
    applyUrl: job.url,
    postedAt: job.postedAt ?? null,
    updatedAt: null,
    pay: null,
    listHash: hash,
  };
}
