import { RequestLimiter } from '@/lib/http/limit';
import { writeDay, indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import type { JobLink } from '@/modules/reach';
import { JobFeedError, type JobFeedProvider } from '@/ports/job-feed';
import { getPorts } from '@/ports/registry';
import { loadFirstSeen, type KnownCompany } from './queries';
import type { Finding } from './types';

/**
 * Is this job on its public board right now? Boards are read through the job feed, which only
 * ever calls Greenhouse, Lever and Ashby, with its own time and size limits. A board is read once
 * for everybody who asks within five minutes, and strangers together cannot ask for many.
 */
type BoardLink = Extract<JobLink, { kind: 'board' }>;
interface Listed {
  title: string;
  places: string[];
  postedAt: Date | null;
}
/** Null: there is no such board. */
type Board = Map<string, Listed | null> | null;

const KEEP_MS = 5 * 60_000;
const MAX_KEPT = 40;
const WAIT_MS = 12_000;
const SITE: Record<JobFeedProvider, { name: string; home: string }> = {
  greenhouse: { name: 'Greenhouse', home: 'https://boards.greenhouse.io/' },
  lever: { name: 'Lever', home: 'https://jobs.lever.co/' },
  ashby: { name: 'Ashby', home: 'https://jobs.ashbyhq.com/' },
};

const kept = new Map<string, { at: number; board: Promise<Board> }>();
let reads = new RequestLimiter(20);
export const forgetBoards = (): void => {
  kept.clear();
  reads = new RequestLimiter(20);
};

class BusyError extends Error {}

function readBoard(provider: JobFeedProvider, token: string, now: number): Promise<Board> {
  const key = `${provider}/${token.toLowerCase()}`;
  const held = kept.get(key);
  if (held && now - held.at < KEEP_MS) return held.board;
  if (!reads.allows('all', now)) return Promise.reject(new BusyError());
  const mine = { at: now, board: fetchBoard(provider, token) };
  kept.delete(key);
  kept.set(key, mine);
  for (const oldest of kept.keys()) {
    if (kept.size <= MAX_KEPT) break;
    kept.delete(oldest);
  }
  mine.board.catch(() => {
    if (kept.get(key) === mine) kept.delete(key);
  });
  return mine.board;
}

async function fetchBoard(provider: JobFeedProvider, token: string): Promise<Board> {
  const signal = AbortSignal.timeout(WAIT_MS);
  // Boards are read one after another, so waiting for a turn counts as well.
  const tooLong = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(new JobFeedError('timeout', 'Took too long.')));
  });
  try {
    const { roles, skippedIds = [] } = await Promise.race([
      getPorts().jobFeed.listRoles({ provider, boardToken: token }, { signal }),
      tooLong,
    ]);
    // Only what is shown is kept: never the text of the postings.
    return new Map<string, Listed | null>([
      ...skippedIds.map((id) => [id, null] as const),
      ...roles.map(
        ({ externalId, title, locations, postedAt }) =>
          [externalId, { title, places: locations.slice(0, 3), postedAt }] as const,
      ),
    ]);
  } catch (error) {
    if (error instanceof JobFeedError && error.kind === 'not_found') return null;
    throw error;
  }
}

const day = (at: Date) => writeDay(indiaDate(at));
/** An address in a title would show someone's contact to strangers. */
const safeTitle = (title: string) => (title.includes('@') ? 'Not shown' : title);

export async function judgeBoard(
  link: BoardLink,
  known: KnownCompany[],
  now: number,
): Promise<Finding> {
  const { provider, token, jobId } = link;
  const { name: siteName, home } = SITE[provider];
  const company =
    known.find(
      ({ board }) =>
        board?.provider === provider && board.token.toLowerCase() === token.toLowerCase(),
    ) ?? null;
  const whose = company ? `${company.name}’s own job board` : `the “${token}” board on ${siteName}`;
  const source = `${siteName}’s public list of jobs, read in the last 5 minutes`;
  const board = { href: `${home}${token}`, label: 'Open the board' };

  let jobs: Board;
  try {
    jobs = await readBoard(provider, token, now);
  } catch (error) {
    // The kind of fault only. The link was pasted by a visitor and is not logged.
    getLogger().warn('check.board_unread', {
      provider,
      reason: error instanceof JobFeedError ? error.kind : error instanceof Error ? error.name : '',
    });
    return {
      tone: 'unknown',
      title: `We could not reach ${siteName} just now`,
      text: 'So we cannot say if this job is still listed. Try again in a few minutes, or look on the company’s own website.',
      source: `${siteName}, tried just now`,
    };
  }
  if (jobs === null) {
    return {
      tone: 'care',
      title: `There is no such job board on ${siteName}`,
      text: 'The link may be mistyped, or the board was taken down. Look for the job on the company’s own website.',
      source,
    };
  }
  if (jobId === null) {
    return {
      tone: 'unknown',
      title: 'This link opens a list, not one job',
      text: `There ${jobs.size === 1 ? 'is 1 open job' : `are ${jobs.size} open jobs`} on ${whose} now. Open the job you were told about and paste its link.`,
      source,
      link: board,
    };
  }
  const firstSeen = company ? await loadFirstSeen(company.id, provider, jobId) : null;
  const seen = firstSeen ? [{ label: 'First seen by Rolish', value: day(firstSeen) }] : [];
  if (!jobs.has(jobId)) {
    return {
      tone: 'care',
      title: `This job is not on ${whose} now`,
      text: 'It may be filled or closed. If someone still offers it to you, ask the company through its own website.',
      facts: seen,
      source,
      link: board,
    };
  }
  const job = jobs.get(jobId) ?? null;
  return {
    tone: company ? 'found' : 'unknown',
    title: `This job is open on ${whose}`,
    text: company
      ? 'Anyone can copy a link to an open job. Apply on this board yourself, not through the person who wrote to you.'
      : 'We do not know the company behind this board. Open the company’s own website and see if its careers page leads here.',
    facts: [
      ...(job ? [{ label: 'Job', value: safeTitle(job.title) }] : []),
      ...(company ? [{ label: 'Company', value: company.name }] : []),
      ...(job && job.places.length > 0 ? [{ label: 'Place', value: job.places.join('; ') }] : []),
      ...(job?.postedAt ? [{ label: 'Posted', value: day(job.postedAt) }] : []),
      ...seen,
    ],
    source,
    link: board,
  };
}
