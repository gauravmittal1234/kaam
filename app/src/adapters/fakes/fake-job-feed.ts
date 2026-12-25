import type { FeedRole, JobFeedPort, JobFeedSource } from '@/ports/job-feed';

/** Returns only the roles a test put in. */
export class FakeJobFeed implements JobFeedPort {
  private readonly boards = new Map<string, FeedRole[]>();

  set(source: JobFeedSource, roles: FeedRole[]): void {
    this.boards.set(`${source.provider}:${source.boardToken}`, roles);
  }

  async listRoles(source: JobFeedSource): Promise<FeedRole[]> {
    return this.boards.get(`${source.provider}:${source.boardToken}`) ?? [];
  }
}
