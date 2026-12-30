import {
  JobFeedError,
  type FeedResult,
  type FeedRole,
  type JobFeedPort,
  type JobFeedSource,
  type ListRolesOptions,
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
  /** What each call sent of earlier reads. */
  readonly asked: ListRolesOptions[] = [];
  private readonly boards = new Map<string, FeedResult | Error>();

  private key(source: JobFeedSource): string {
    return `${source.provider}:${source.boardToken}`;
  }

  /** `more` is what else the adapter says, such as postings it found and could not read. */
  set(
    source: JobFeedSource,
    roles: FeedRole[],
    more: Omit<Partial<FeedResult>, 'roles'> = {},
  ): void {
    this.boards.set(this.key(source), { roles, skipped: 0, ...more });
  }

  fail(
    source: JobFeedSource,
    error: Error = new JobFeedError('unavailable', 'Board is down.'),
  ): void {
    this.boards.set(this.key(source), error);
  }

  async listRoles(source: JobFeedSource, options: ListRolesOptions = {}): Promise<FeedResult> {
    this.calls.push(source);
    this.asked.push(options);
    const board = this.boards.get(this.key(source)) ?? { roles: [], skipped: 0 };
    if (board instanceof Error) throw board;
    return board;
  }
}
