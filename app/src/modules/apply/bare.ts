import { writeDay } from '@/lib/india-time';
import type { JobSiteKind } from './sites';

const BARE = 'The email has only its title, company and place.';
export const bareText = (site: JobSiteKind, on: string) =>
  `${site.name} sent this job in an email on ${writeDay(on)}. ${BARE} Open the job to read the rest.`;
/** Whether a job is one of ours above, with no post to read. By its first words. */
export const isBareText = (opening: string) => opening.includes(BARE);
