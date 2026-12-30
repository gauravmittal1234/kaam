import {
  JobFeedError,
  type FeedResult,
  type JobFeedPort,
  type JobFeedProvider,
  type JobFeedSource,
  type ListRolesOptions,
} from '@/ports/job-feed';
import { readAshbyBoard } from './ashby';
import { readGreenhouseBoard } from './greenhouse';
import { realSleep, type FetchFeedOptions } from './http';
import { readLeverBoard } from './lever';
import { readSmartRecruitersBoard } from './smartrecruiters';

export interface LiveJobFeedOptions extends Omit<FetchFeedOptions, 'signal' | 'stamp'> {
  /** Wait this long between one board and the next. Lever asks for a second. */
  pauseMs?: number;
  /** Read SmartRecruiters. Off unless it was switched on. */
  isSmartRecruitersOn?: boolean;
}

export const DEFAULT_FEED_PAUSE_MS = 1000;

type Reader = (
  boardToken: string,
  options: FetchFeedOptions & Pick<ListRolesOptions, 'known'>,
) => Promise<FeedResult>;

/** A new board system is a line here. See `@/lib/job-boards`, and `./paged` for a long list. */
const READERS: Record<JobFeedProvider, Reader> = {
  greenhouse: readGreenhouseBoard,
  lever: readLeverBoard,
  ashby: readAshbyBoard,
  smartrecruiters: readSmartRecruitersBoard,
};

/**
 * The real public job-board feeds. Polite by construction: within one process only one
 * board of a provider is read at a time, with a pause before the next, however many callers ask.
 * Providers do not wait for each other.
 */
export class LiveJobFeed implements JobFeedPort {
  /** The last read of each provider. */
  private readonly last = new Map<JobFeedProvider, Promise<unknown>>();

  constructor(private readonly options: LiveJobFeedOptions = {}) {}

  listRoles(source: JobFeedSource, call: ListRolesOptions = {}): Promise<FeedResult> {
    const {
      pauseMs = DEFAULT_FEED_PAUSE_MS,
      isSmartRecruitersOn = false,
      ...fetchOptions
    } = this.options;
    const sleep = fetchOptions.sleep ?? realSleep;
    const { provider } = source;
    if (provider === 'smartrecruiters' && !isSmartRecruitersOn) {
      return Promise.reject(new JobFeedError('rejected', 'SmartRecruiters is switched off.'));
    }
    const before = this.last.get(provider);
    const run = async (): Promise<FeedResult> => {
      if (before) await sleep(pauseMs);
      const options = { ...fetchOptions, ...call };
      return READERS[provider](source.boardToken, options);
    };
    const next = (before ?? Promise.resolve()).then(run);
    this.last.set(
      provider,
      next.catch(() => undefined),
    );
    return next;
  }
}
