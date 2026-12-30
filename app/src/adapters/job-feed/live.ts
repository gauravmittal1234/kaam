import { isOptionalBoard, JOB_BOARD_IDS, JOB_BOARDS } from '@/lib/job-boards';
import {
  JobFeedError,
  type FeedResult,
  type JobFeedPort,
  type JobFeedProvider,
  type JobFeedSource,
  type ListRolesOptions,
} from '@/ports/job-feed';
import { readAmazon } from './amazon';
import { readAshbyBoard } from './ashby';
import { readCognizant } from './cognizant';
import { readGreenhouseBoard } from './greenhouse';
import { realSleep, type FetchFeedOptions } from './http';
import { readKekaBoard } from './keka';
import { readLeverBoard } from './lever';
import { readOracleSite } from './oracle';
import { Robots } from './robots';
import { readSmartRecruitersBoard } from './smartrecruiters';
import { readSuccessFactorsSite } from './successfactors';

export interface LiveJobFeedOptions extends Omit<
  FetchFeedOptions,
  'signal' | 'stamp' | 'isStrict'
> {
  /** Wait this long between one board and the next. Lever asks for a second. */
  pauseMs?: number;
  /** The kinds of board that may be read. Left out: the ones that are always read. */
  sources?: readonly JobFeedProvider[];
  now?: () => number;
}

export const DEFAULT_FEED_PAUSE_MS = 1000;
/** After a "slow down", nothing more is asked of that kind of board for this long. */
const SLOW_DOWN_MS = 60 * 60 * 1000;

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
  successfactors: readSuccessFactorsSite,
  oracle: readOracleSite,
  amazon: readAmazon,
  cognizant: readCognizant,
  keka: readKekaBoard,
};

/**
 * The real public job-board feeds. Polite by construction: within one process only one
 * board of a provider is read at a time, with a pause before the next, however many callers ask.
 * Providers do not wait for each other.
 *
 * Greenhouse, Lever and Ashby publish their addresses for this use. Of every other host the
 * robots.txt is asked first, before each address, and "no" ends it.
 */
export class LiveJobFeed implements JobFeedPort {
  /** The last read of each provider. */
  private readonly last = new Map<JobFeedProvider, Promise<unknown>>();
  private readonly quietUntil = new Map<JobFeedProvider, number>();
  private readonly now: () => number;
  private readonly robots: Robots;

  constructor(private readonly options: LiveJobFeedOptions = {}) {
    this.now = options.now ?? Date.now;
    this.robots = new Robots(this.now);
  }

  listRoles(source: JobFeedSource, call: ListRolesOptions = {}): Promise<FeedResult> {
    const {
      pauseMs = DEFAULT_FEED_PAUSE_MS,
      sources = JOB_BOARD_IDS.filter((board) => !isOptionalBoard(board)),
      now: _,
      ...fetchOptions
    } = this.options;
    const sleep = fetchOptions.sleep ?? realSleep;
    const { provider } = source;
    const { name } = JOB_BOARDS[provider];
    if (!sources.includes(provider)) {
      return Promise.reject(new JobFeedError('rejected', `${name} is switched off.`));
    }
    const before = this.last.get(provider);
    const run = async (): Promise<FeedResult> => {
      if ((this.quietUntil.get(provider) ?? 0) > this.now()) {
        throw new JobFeedError('busy', `${name} asked us to slow down.`);
      }
      if (before) await sleep(pauseMs);
      const options = { ...fetchOptions, ...call };
      return READERS[provider](
        source.boardToken,
        isOptionalBoard(provider) ? this.strict(provider, options) : options,
      );
    };
    const next = (before ?? Promise.resolve()).then(run);
    this.last.set(
      provider,
      next.catch(() => undefined),
    );
    return next;
  }

  /** Every request, also one a reader makes on its way, asks the host's rules first. */
  private strict<Options extends FetchFeedOptions>(
    provider: JobFeedProvider,
    options: Options,
  ): Options {
    const strict = { ...options, isStrict: true };
    const plain = options.fetch ?? globalThis.fetch;
    return {
      ...strict,
      fetch: async (address, init) => {
        await this.robots.check(String(address), strict);
        const response = await plain(address, init);
        if (response.status === 429) this.quietUntil.set(provider, this.now() + SLOW_DOWN_MS);
        // Sent on to a host whose rules were not asked.
        if (response.url && new URL(response.url).host !== new URL(String(address)).host) {
          throw new JobFeedError('rejected', 'The job board has moved to another host.');
        }
        return response;
      },
    };
  }
}
