import type { Engagement } from '@/lib/engagement';

export type JobFeedProvider = 'greenhouse' | 'lever' | 'ashby';

export interface JobFeedSource {
  provider: JobFeedProvider;
  /** The company's public board name on that provider. */
  boardToken: string;
}

/**
 * 'project': one fee for the whole project. 'unstated': the posting gives figures but not
 * the period they cover.
 */
export type PayInterval = 'year' | 'month' | 'week' | 'day' | 'hour' | 'project' | 'unstated';

/** A pay range exactly as the posting states it. Whole units of the currency. */
export interface FeedPay {
  min: number | null;
  max: number | null;
  /** ISO 4217, upper case. */
  currency: string;
  interval: PayInterval;
}

/** One open role as published on a public careers feed. All text is untrusted. */
export interface FeedRole {
  externalId: string;
  title: string;
  /** Every place the posting names, as written. May be empty. */
  locations: string[];
  /** ISO 3166 two-letter country, when the feed states one. */
  countryCode: string | null;
  /** True or false when the feed says; null when it does not. */
  isRemote: boolean | null;
  department: string | null;
  employmentType: string | null;
  /** Set only for a role posted on Rolish, where the hiring user chose it. */
  engagement?: Engagement;
  contractMonths?: number | null;
  /** Plain text: markup removed, paragraphs and bullets kept. */
  descriptionText: string;
  applyUrl: string;
  postedAt: Date | null;
  updatedAt: Date | null;
  pay: FeedPay | null;
}

export interface FeedResult {
  roles: FeedRole[];
  /** Postings in the response that could not be read and were left out. */
  skipped: number;
  /**
   * The ids of skipped postings, where an id could still be read. Such a posting is on
   * the board, so it must not be taken for one that has gone.
   */
  skippedIds?: string[];
}

export type JobFeedErrorKind =
  'not_found' | 'timeout' | 'unavailable' | 'invalid_response' | 'rejected';

/** A failed feed read. The message never carries response bodies. */
export class JobFeedError extends Error {
  readonly kind: JobFeedErrorKind;
  readonly status: number | undefined;

  constructor(kind: JobFeedErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'JobFeedError';
    this.kind = kind;
    this.status = status;
  }
}

export interface JobFeedPort {
  /** Every posting currently open on the board. Throws `JobFeedError` when it cannot be read. */
  listRoles(source: JobFeedSource, options?: { signal?: AbortSignal }): Promise<FeedResult>;
}
