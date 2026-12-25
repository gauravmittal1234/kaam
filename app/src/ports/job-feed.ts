export type JobFeedProvider = 'greenhouse' | 'lever' | 'ashby';

export interface JobFeedSource {
  provider: JobFeedProvider;
  /** The company's public board name on that provider. */
  boardToken: string;
}

/** One open role as published on a public careers feed. All text is untrusted. */
export interface FeedRole {
  externalId: string;
  title: string;
  location: string | null;
  department: string | null;
  descriptionText: string;
  applyUrl: string;
  postedAt: Date | null;
}

export interface JobFeedPort {
  listRoles(source: JobFeedSource): Promise<FeedRole[]>;
}
