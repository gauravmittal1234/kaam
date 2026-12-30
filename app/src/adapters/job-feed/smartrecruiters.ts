import { z } from 'zod';
import type { FeedResult, FeedRole } from '@/ports/job-feed';
import { fetchFeed, fetchFeedJson, realSleep, UNCHANGED, type FetchFeedOptions } from './http';
import { htmlToText } from './html-to-text';
import { listHash, readDetails, readPages } from './paged';
import {
  LIMITS,
  assertBoardToken,
  cleanLocations,
  employmentType,
  httpsUrl,
  invalid,
  shortText,
  title,
  toDate,
} from './shared';

/**
 * SmartRecruiters Posting API (public, no key).
 * GET https://api.smartrecruiters.com/v1/companies/{id}/postings?country=in&limit=100&offset=0
 * GET https://api.smartrecruiters.com/v1/companies/{id}/postings/{postingId}
 * Docs: https://developers.smartrecruiters.com/docs/posting-api (checked 31 Dec 2026).
 *
 * ON HOLD, off, and no company of theirs is on our list. It answers without a key, but its docs speak of
 * customers with a key and its robots.txt keeps out every client but one: whoever switches it
 * on should have asked them first.
 *
 * The list has no descriptions, so each posting costs a request of its own: made once, and
 * again only when the list says something else about it. Only jobs in India are asked for:
 * some of these companies list thousands elsewhere. An unknown company answers with an
 * empty list, not with 404.
 */

const API = 'https://api.smartrecruiters.com/v1/companies';
const PAGE = 100;
/** More than three times the largest board seen (822). */
const MAX_PAGES = 30;
/** See `listHash`. */
const RULES = 1;

const label = z.object({ label: z.string().nullish() }).nullish();
const place = z
  .object({
    city: z.string().nullish(),
    country: z.string().nullish(),
    remote: z.boolean().nullish(),
    hybrid: z.boolean().nullish(),
  })
  .nullish();

const page = z.object({ totalFound: z.number().int().min(0), content: z.array(z.unknown()) });
const listed = z.object({
  id: z.string().min(1).max(LIMITS.externalId),
  name: z.string(),
  releasedDate: z.string().nullish(),
  jobAdId: z.string().nullish(),
  location: place,
  department: label,
  function: label,
  typeOfEmployment: label,
});

const section = z.object({ title: z.string().nullish(), text: z.string().nullish() }).nullish();
const posting = z.object({
  id: z.string().min(1).max(LIMITS.externalId),
  name: title,
  postingUrl: httpsUrl,
  releasedDate: z.string().nullish(),
  location: place,
  department: label,
  function: label,
  typeOfEmployment: label,
  // Without its text a posting is of no use, and a change of shape must not pass for one.
  jobAd: z.object({
    sections: z.object({
      companyDescription: section,
      jobDescription: section,
      qualifications: section,
      additionalInformation: section,
    }),
  }),
});

function toRole(job: z.output<typeof posting>, hash: string): FeedRole {
  const { companyDescription, jobDescription, qualifications, additionalInformation } =
    job.jobAd.sections;
  const html = [companyDescription, jobDescription, qualifications, additionalInformation]
    .filter((part) => part?.text?.trim())
    .map((part) => `<p>${part?.title ?? ''}</p><div>${part?.text ?? ''}</div>`)
    .join('');
  const country = (job.location?.country ?? '').trim().toUpperCase();
  const city = job.location?.city?.trim();
  const land = country === 'IN' ? 'India' : country;
  return {
    externalId: job.id,
    title: job.name,
    locations: cleanLocations([[city, land].filter(Boolean).join(', ')]),
    countryCode: /^[A-Z]{2}$/.test(country) ? country : null,
    isRemote: job.location?.remote ?? null,
    department: shortText(LIMITS.department).parse(job.department?.label ?? job.function?.label),
    employmentType: employmentType(job.typeOfEmployment?.label),
    descriptionText: htmlToText(html),
    applyUrl: job.postingUrl,
    postedAt: toDate(job.releasedDate),
    updatedAt: null,
    pay: null,
    listHash: hash,
  };
}

export async function readSmartRecruitersBoard(
  boardToken: string,
  options: FetchFeedOptions & { known?: ReadonlyMap<string, string>; maxDetails?: number } = {},
): Promise<FeedResult> {
  const base = `${API}/${assertBoardToken(boardToken)}/postings`;
  const { known, maxDetails, stamp, ...http } = options;
  const sleep = options.sleep ?? realSleep;
  let isUnchanged = false;
  let newStamp: FeedResult['stamp'];
  const pages = await readPages({
    size: PAGE,
    maxPages: MAX_PAGES,
    sleep,
    readPage: async (offset) => {
      const url = `${base}?country=in&limit=${PAGE}&offset=${offset}`;
      const answer = await fetchFeed(url, { ...http, stamp: offset === 0 ? stamp : null });
      if (answer.isUnchanged) {
        isUnchanged = true;
        return { items: [], total: 0 };
      }
      const parsed = page.safeParse(answer.body);
      if (!parsed.success) throw invalid('SmartRecruiters');
      const { content, totalFound } = parsed.data;
      // The stamp of one page says nothing about the others.
      if (offset === 0 && content.length >= totalFound) newStamp = answer.stamp;
      return { items: content, total: totalFound };
    },
  });
  if (isUnchanged) return UNCHANGED;

  const result = await readDetails({
    pages,
    known,
    maxDetails,
    sleep,
    entryOf: (item) => {
      const parsed = listed.safeParse(item);
      return parsed.success ? { id: parsed.data.id, hash: listHash(RULES, parsed.data) } : null;
    },
    readOne: async (id, hash) => {
      const body = await fetchFeedJson(`${base}/${encodeURIComponent(id)}`, http);
      const parsed = posting.safeParse(body);
      return parsed.success && parsed.data.id === id ? toRole(parsed.data, hash) : null;
    },
  });
  // While something is still to be read, "nothing changed" would leave it unread.
  const isDone = result.skipped === 0 && !result.pendingIds?.length;
  return isDone && newStamp ? { ...result, stamp: newStamp } : result;
}
