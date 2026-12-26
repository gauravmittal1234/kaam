import {
  JobFeedError,
  type FeedResult,
  type FeedRole,
  type JobFeedPort,
  type JobFeedSource,
} from '@/ports/job-feed';

/** A fictional posting with every field filled; tests override what they care about. */
export function fakeFeedRole(overrides: Partial<FeedRole> = {}): FeedRole {
  return {
    externalId: 'ext-1',
    title: 'Product Manager',
    locations: ['Bengaluru, India'],
    countryCode: null,
    isRemote: false,
    department: 'Product',
    employmentType: 'Full-time',
    descriptionText: 'Own the roadmap.',
    applyUrl: 'https://jobs.example.test/ext-1',
    postedAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: null,
    pay: null,
    ...overrides,
  };
}

/** Returns only the roles a test put in. A board can be made to fail. */
export class FakeJobFeed implements JobFeedPort {
  readonly calls: JobFeedSource[] = [];
  private readonly boards = new Map<string, FeedResult | Error>();

  private key(source: JobFeedSource): string {
    return `${source.provider}:${source.boardToken}`;
  }

  /** `unread` stands for postings the adapter found on the board and could not read. */
  set(
    source: JobFeedSource,
    roles: FeedRole[],
    unread: { skipped: number; skippedIds?: string[] } = { skipped: 0 },
  ): void {
    this.boards.set(this.key(source), { roles, ...unread });
  }

  fail(
    source: JobFeedSource,
    error: Error = new JobFeedError('unavailable', 'Board is down.'),
  ): void {
    this.boards.set(this.key(source), error);
  }

  async listRoles(source: JobFeedSource): Promise<FeedResult> {
    this.calls.push(source);
    const board = this.boards.get(this.key(source)) ?? { roles: [], skipped: 0 };
    if (board instanceof Error) throw board;
    return board;
  }
}
