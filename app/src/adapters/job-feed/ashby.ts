import { z } from 'zod';
import type { FeedResult } from '@/ports/job-feed';
import { fetchFeed, UNCHANGED, type FetchFeedOptions } from './http';
import { htmlToText } from './html-to-text';
import {
  LIMITS,
  assertBoardToken,
  cleanLocations,
  collect,
  employmentType,
  httpsUrl,
  invalid,
  pay,
  payInterval,
  shortText,
  title,
  toDate,
} from './shared';

/**
 * Ashby public job posting API (no key).
 * GET https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true
 * Docs: https://developers.ashbyhq.com/docs/public-job-posting-api (checked 26 Dec 2026).
 */

const envelope = z.object({ jobs: z.array(z.unknown()) });

const address = z.object({ addressCountry: z.string().nullish() }).nullish();

const posting = z.object({
  id: z.string().min(1).max(LIMITS.externalId),
  title,
  jobUrl: httpsUrl,
  isListed: z.boolean().nullish(),
  location: z.string().nullish(),
  address: z.object({ postalAddress: address }).nullish(),
  secondaryLocations: z.array(z.object({ location: z.string().nullish(), address })).nullish(),
  department: z.string().nullish(),
  team: z.string().nullish(),
  employmentType: z.string().nullish(),
  isRemote: z.boolean().nullish(),
  workplaceType: z.string().nullish(),
  publishedAt: z.string().nullish(),
  descriptionHtml: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  compensation: z
    .object({
      summaryComponents: z
        .array(
          z.object({
            compensationType: z.string().nullish(),
            interval: z.string().nullish(),
            currencyCode: z.string().nullish(),
            minValue: z.number().nullish(),
            maxValue: z.number().nullish(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});

/** "Bengaluru" with country "India" becomes "Bengaluru, India"; nothing is added twice. */
function withCountry(place: string | null | undefined, country: string | null | undefined): string {
  const name = (place ?? '').trim();
  const nation = (country ?? '').trim();
  if (!name) return nation;
  if (!nation || name.toLowerCase().includes(nation.toLowerCase())) return name;
  return `${name}, ${nation}`;
}

function remote(workplaceType: string | null | undefined, isRemote: boolean | null | undefined) {
  const value = (workplaceType ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (value === 'remote') return true;
  if (value === 'onsite' || value === 'hybrid') return false;
  return isRemote ?? null;
}

export async function readAshbyBoard(
  boardToken: string,
  options: FetchFeedOptions = {},
): Promise<FeedResult> {
  const token = assertBoardToken(boardToken);
  const answer = await fetchFeed(
    `https://api.ashbyhq.com/posting-api/job-board/${token}?includeCompensation=true`,
    options,
  );
  if (answer.isUnchanged) return UNCHANGED;
  const parsed = envelope.safeParse(answer.body);
  if (!parsed.success) throw invalid('Ashby');
  const read = collect(parsed.data.jobs, posting, (job) => {
    if (job.isListed === false) return null;
    const salary = (job.compensation?.summaryComponents ?? []).find(
      (part) => part.compensationType === 'Salary',
    );
    return {
      externalId: job.id,
      title: job.title,
      locations: cleanLocations([
        withCountry(job.location, job.address?.postalAddress?.addressCountry),
        ...(job.secondaryLocations ?? []).map((place) =>
          withCountry(place.location, place.address?.addressCountry),
        ),
      ]),
      countryCode: null,
      isRemote: remote(job.workplaceType, job.isRemote),
      department: shortText(LIMITS.department).parse(job.department ?? job.team),
      employmentType: employmentType(job.employmentType?.replace(/([a-z])([A-Z])/g, '$1 $2')),
      descriptionText: htmlToText(job.descriptionHtml ?? job.descriptionPlain ?? ''),
      applyUrl: job.jobUrl,
      postedAt: toDate(job.publishedAt),
      updatedAt: null,
      pay: salary
        ? pay({
            min: salary.minValue,
            max: salary.maxValue,
            currency: salary.currencyCode,
            interval: payInterval(salary.interval),
          })
        : null,
    };
  });
  return { ...read, stamp: answer.stamp };
}
