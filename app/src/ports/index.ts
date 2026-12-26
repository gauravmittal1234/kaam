import type { EmailFinderPort } from './email-finder';
import type { JobFeedPort } from './job-feed';
import type { LlmPort } from './llm';
import type { MailPort } from './mail';
import type { NotifyPort } from './notify';
import type { PaymentsPort } from './payments';
import type { StoragePort } from './storage';

export type * from './email-finder';
export type * from './job-feed';
export { JobFeedError } from './job-feed';
export type * from './llm';
export { LlmError } from './llm';
export type * from './mail';
export type * from './notify';
export type * from './payments';
export type * from './storage';

/** Every outside service the app talks to. */
export interface Ports {
  llm: LlmPort;
  jobFeed: JobFeedPort;
  mail: MailPort;
  emailFinder: EmailFinderPort;
  payments: PaymentsPort;
  storage: StoragePort;
  notify: NotifyPort;
}
