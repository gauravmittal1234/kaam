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
  private readonly boards = new Map<string, FeedRole[] | Error>();

  private key(source: JobFeedSource): string {
    return `${source.provider}:${source.boardToken}`;
  }

  set(source: JobFeedSource, roles: FeedRole[]): void {
    this.boards.set(this.key(source), roles);
  }

  fail(
    source: JobFeedSource,
    error: Error = new JobFeedError('unavailable', 'Board is down.'),
  ): void {
    this.boards.set(this.key(source), error);
  }

  async listRoles(source: JobFeedSource): Promise<FeedResult> {
    this.calls.push(source);
    const board = this.boards.get(this.key(source)) ?? [];
    if (board instanceof Error) throw board;
    return { roles: board, skipped: 0 };
  }
}
