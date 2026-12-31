import type { JobBoard } from '@/lib/job-boards';
import type { Engagement } from '@/lib/engagement';

export type JobFeedProvider = JobBoard;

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
  /** What the board's list said of it, for a board that keeps descriptions apart. */
  listHash?: string;
  /** The same job in further places: each place's own page, by the name in `locations`. */
  placeLinks?: Record<string, string>;
}

/** What a board sent with its last answer, to ask it "has this changed?" next time. */
export interface BoardStamp {
  etag: string | null;
  lastModified: string | null;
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
  /** The board says that nothing changed since `stamp`. Every other field is then empty. */
  isUnchanged?: boolean;
  /** To be sent back next time. Left out when the answer cannot stand for the whole board. */
  stamp?: BoardStamp;
  /** On the board, and the same as what `known` holds: not read again. */
  unchangedIds?: string[];
  /** On the board, new or changed, and not read yet: there were too many for one go. */
  pendingIds?: string[];
  /** The board stopped answering part of the way: asking for the rest at once is no use. */
  isCutShort?: boolean;
  /** The list may be missing some postings: nothing may be taken for gone. */
  isIncomplete?: boolean;
  /** How many postings the board has in all, when only some of them were taken. */
  onBoard?: number;
}

export interface ListRolesOptions {
  signal?: AbortSignal;
  stamp?: BoardStamp | null;
  /** The `listHash` of each posting read before, by its id. */
  known?: ReadonlyMap<string, string>;
}

/** 'refused': the host does not want us there. 'busy': it asked us to slow down. */
export type JobFeedErrorKind =
  'not_found' | 'timeout' | 'unavailable' | 'invalid_response' | 'rejected' | 'refused' | 'busy';

/** A failed feed read. The message never carries response bodies. */
export class JobFeedError extends Error {
  readonly kind: JobFeedErrorKind;
  readonly status: number | undefined;
  /** Refused by the host's robots.txt, not by an answer. */
  readonly isHostRule: boolean;

  constructor(
    kind: JobFeedErrorKind,
    message: string,
    status?: number,
    { isHostRule = false }: { isHostRule?: boolean } = {},
  ) {
    super(message);
    this.isHostRule = isHostRule;
    this.name = 'JobFeedError';
    this.kind = kind;
    this.status = status;
  }
}

export interface JobFeedPort {
  /** Every posting currently open on the board. Throws `JobFeedError` when it cannot be read. */
  listRoles(source: JobFeedSource, options?: ListRolesOptions): Promise<FeedResult>;
}
