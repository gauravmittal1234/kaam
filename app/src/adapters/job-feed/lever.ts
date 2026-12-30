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
 * Lever Postings API (public, no key).
 * GET https://api.lever.co/v0/postings/{site}?mode=json
 * Docs: https://github.com/lever/postings-api (checked 26 Dec 2026).
 * Companies on Lever's EU instance are served from api.eu.lever.co; none are in the seed list.
 */

const posting = z.object({
  id: z.string().min(1).max(LIMITS.externalId),
  text: title,
  hostedUrl: httpsUrl,
  categories: z
    .object({
      location: z.string().nullish(),
      allLocations: z.array(z.string()).nullish(),
      department: z.string().nullish(),
      team: z.string().nullish(),
      commitment: z.string().nullish(),
    })
    .nullish(),
  country: z.string().nullish(),
  workplaceType: z.string().nullish(),
  createdAt: z.number().nullish(),
  description: z.string().nullish(),
  descriptionPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string().nullish(), content: z.string().nullish() })).nullish(),
  additional: z.string().nullish(),
  salaryRange: z
    .object({
      min: z.number().nullish(),
      max: z.number().nullish(),
      currency: z.string().nullish(),
      interval: z.string().nullish(),
    })
    .nullish(),
});

function remote(workplaceType: string | null | undefined): boolean | null {
  const value = (workplaceType ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (value === 'remote') return true;
  if (value === 'onsite' || value === 'hybrid') return false;
  return null;
}

export async function readLeverBoard(
  boardToken: string,
  options: FetchFeedOptions = {},
): Promise<FeedResult> {
  const token = assertBoardToken(boardToken);
  const answer = await fetchFeed(`https://api.lever.co/v0/postings/${token}?mode=json`, options);
  if (answer.isUnchanged) return UNCHANGED;
  if (!Array.isArray(answer.body)) throw invalid('Lever');
  const read = collect(answer.body, posting, (job) => {
    const parts = [
      htmlToText(job.description ?? job.descriptionPlain ?? ''),
      ...(job.lists ?? []).map((list) =>
        [htmlToText(list.text ?? ''), htmlToText(`<ul>${list.content ?? ''}</ul>`)]
          .filter(Boolean)
          .join('\n\n'),
      ),
      htmlToText(job.additional ?? ''),
    ].filter(Boolean);
    const country = (job.country ?? '').trim().toUpperCase();
    const range = job.salaryRange;
    return {
      externalId: job.id,
      title: job.text,
      locations: cleanLocations([
        job.categories?.location,
        ...(job.categories?.allLocations ?? []),
      ]),
      countryCode: /^[A-Z]{2}$/.test(country) ? country : null,
      isRemote: remote(job.workplaceType),
      department: shortText(LIMITS.department).parse(
        job.categories?.department ?? job.categories?.team,
      ),
      employmentType: employmentType(job.categories?.commitment),
      descriptionText: htmlToText(parts.map((part) => `<p>${escapeForJoin(part)}</p>`).join('')),
      applyUrl: job.hostedUrl,
      postedAt: toDate(job.createdAt),
      updatedAt: null,
      pay: range
        ? pay({
            min: range.min,
            max: range.max,
            currency: range.currency,
            interval: payInterval(range.interval),
          })
        : null,
    };
  });
  return { ...read, stamp: answer.stamp };
}

/** Parts are already plain text; re-joining through htmlToText applies the one length cap. */
function escapeForJoin(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br>');
}
