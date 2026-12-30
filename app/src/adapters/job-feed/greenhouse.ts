import { z } from 'zod';
import type { FeedResult } from '@/ports/job-feed';
import { fetchFeed, UNCHANGED, type FetchFeedOptions } from './http';
import { htmlToText } from './html-to-text';
import {
  LIMITS,
  assertBoardToken,
  cleanLocations,
  collect,
  httpsUrl,
  invalid,
  pay,
  payInterval,
  shortText,
  title,
  toDate,
} from './shared';

/**
 * Greenhouse Job Board API (public, no key).
 * GET https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true&pay_transparency=true
 * Docs: https://developers.greenhouse.io/job-board.html (checked 26 Dec 2026).
 * `content` is HTML that arrives entity-escaped. Pay figures are in hundredths.
 */

const envelope = z.object({ jobs: z.array(z.unknown()) });

const posting = z.object({
  id: z
    .union([z.number(), z.string()])
    .transform(String)
    .pipe(z.string().min(1).max(LIMITS.externalId)),
  title,
  absolute_url: httpsUrl,
  location: z.object({ name: z.string().nullish() }).nullish(),
  offices: z
    .array(z.object({ name: z.string().nullish(), location: z.string().nullish() }))
    .nullish(),
  departments: z.array(z.object({ name: z.string().nullish() })).nullish(),
  content: z.string().nullish(),
  first_published: z.string().nullish(),
  updated_at: z.string().nullish(),
  pay_input_ranges: z
    .array(
      z.object({
        min_cents: z.number().nullish(),
        max_cents: z.number().nullish(),
        currency_type: z.string().nullish(),
        title: z.string().nullish(),
      }),
    )
    .nullish(),
});

export async function readGreenhouseBoard(
  boardToken: string,
  options: FetchFeedOptions = {},
): Promise<FeedResult> {
  const token = assertBoardToken(boardToken);
  const answer = await fetchFeed(
    `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true&pay_transparency=true`,
    options,
  );
  if (answer.isUnchanged) return UNCHANGED;
  const parsed = envelope.safeParse(answer.body);
  if (!parsed.success) throw invalid('Greenhouse');
  const read = collect(parsed.data.jobs, posting, (job) => {
    const named = (job.location?.name ?? '').split(';');
    const locations = cleanLocations(
      named.some((part) => part.trim())
        ? named
        : (job.offices ?? []).map((o) => o.location ?? o.name),
    );
    const range = job.pay_input_ranges?.[0];
    return {
      externalId: job.id,
      title: job.title,
      locations,
      countryCode: null,
      // Greenhouse has no remote field; the location text is the only signal.
      isRemote: locations.some((place) => /\bremote\b/i.test(place)) ? true : null,
      department: shortText(LIMITS.department).parse(job.departments?.[0]?.name),
      employmentType: null,
      descriptionText: htmlToText(job.content ?? '', { escaped: true }),
      applyUrl: job.absolute_url,
      postedAt: toDate(job.first_published),
      updatedAt: toDate(job.updated_at),
      pay: range
        ? pay({
            min: typeof range.min_cents === 'number' ? range.min_cents / 100 : null,
            max: typeof range.max_cents === 'number' ? range.max_cents / 100 : null,
            currency: range.currency_type,
            interval: payInterval(range.title),
          })
        : null,
    };
  });
  return { ...read, stamp: answer.stamp };
}
