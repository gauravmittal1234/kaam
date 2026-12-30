import type { EmailFinderPort } from './email-finder';
import type { JobFeedPort } from './job-feed';
import type { LlmPort } from './llm';
import type { MailPort } from './mail';
import type { NotifyPort } from './notify';
import type { PayDataPort } from './pay-data';
import type { PaymentsPort } from './payments';
import type { PayoutsPort } from './payouts';
import type { StoragePort } from './storage';
import type { WebResearchPort } from './web-research';
import type { WebSearchPort } from './web-search';

export type * from './email-finder';
export { EmailFinderError } from './email-finder';
export type * from './job-feed';
export { JobFeedError } from './job-feed';
export type * from './llm';
export { LlmError } from './llm';
export type * from './mail';
export { MailNotConnectedError } from './mail';
export type * from './notify';
export type * from './pay-data';
export type * from './payments';
export type * from './payouts';
export type * from './storage';
export type * from './web-research';
export { WebResearchError } from './web-research';
export type * from './web-search';

/** Every outside service the app talks to. */
export interface Ports {
  llm: LlmPort;
  jobFeed: JobFeedPort;
  webResearch: WebResearchPort;
  webSearch: WebSearchPort;
  mail: MailPort;
  emailFinder: EmailFinderPort;
  payments: PaymentsPort;
  payouts: PayoutsPort;
  payData: PayDataPort;
  storage: StoragePort;
  notify: NotifyPort;
}
