import type { FeedResult, JobFeedPort, JobFeedSource } from '@/ports/job-feed';
import { readAshbyBoard } from './ashby';
import { readGreenhouseBoard } from './greenhouse';
import type { FetchFeedOptions } from './http';
import { readLeverBoard } from './lever';

export interface LiveJobFeedOptions extends Omit<FetchFeedOptions, 'signal'> {
  /** Wait this long between one board and the next. */
  pauseMs?: number;
}

export const DEFAULT_FEED_PAUSE_MS = 750;

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The real public job-board feeds. Polite by construction: within one process only one
 * board is read at a time, with a pause before the next, however many callers ask.
 */
export class LiveJobFeed implements JobFeedPort {
  private last: Promise<unknown> = Promise.resolve();
  private started = false;

  constructor(private readonly options: LiveJobFeedOptions = {}) {}

  listRoles(source: JobFeedSource, call: { signal?: AbortSignal } = {}): Promise<FeedResult> {
    const { pauseMs = DEFAULT_FEED_PAUSE_MS, ...fetchOptions } = this.options;
    const sleep = fetchOptions.sleep ?? realSleep;
    const run = async (): Promise<FeedResult> => {
      if (this.started) await sleep(pauseMs);
      this.started = true;
      const options = { ...fetchOptions, signal: call.signal };
      switch (source.provider) {
        case 'greenhouse':
          return readGreenhouseBoard(source.boardToken, options);
        case 'lever':
          return readLeverBoard(source.boardToken, options);
        case 'ashby':
          return readAshbyBoard(source.boardToken, options);
        default:
          throw new Error(`Unknown job feed provider: ${String(source.provider satisfies never)}`);
      }
    };
    const next = this.last.then(run, run);
    this.last = next.catch(() => undefined);
    return next;
  }
}
