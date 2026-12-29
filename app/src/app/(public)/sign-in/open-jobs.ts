import { getLogger } from '@/lib/logger';
import { getCompanyLogos } from '@/modules/companies';
import { getCatalogue } from '@/modules/job-search';

/** Fewer than this says nothing good about Rolish, and the line is left out. */
const ENOUGH_JOBS = 100;
const SHOWN = 6;

export interface OpenJobs {
  jobs: number;
  companies: number;
  /** The companies with the most of them, for the row of marks. */
  most: { name: string; logo?: string }[];
}

/**
 * The open jobs in India that companies publish on their own job boards, counted now, the way the
 * website counts them. Null when there are too few, or when they cannot be read: nobody is kept
 * from signing in by a number.
 */
export async function readOpenJobs(): Promise<OpenJobs | null> {
  try {
    const { open } = await getCatalogue();
    const shown = open.filter(
      (job) => job.provider !== 'manual' && (job.isInIndia || job.remote === 'india'),
    );
    if (shown.length < ENOUGH_JOBS) return null;
    const per = new Map<number, { name: string; jobs: number }>();
    for (const job of shown) {
      const one = per.get(job.companyId) ?? { name: job.companyName, jobs: 0 };
      one.jobs += 1;
      per.set(job.companyId, one);
    }
    const logos = await getCompanyLogos([...per.keys()]);
    const most = [...per]
      .sort((a, b) => Number(logos.has(b[0])) - Number(logos.has(a[0])) || b[1].jobs - a[1].jobs)
      .slice(0, SHOWN)
      .map(([id, { name }]) => ({ name, logo: logos.get(id) }));
    return { jobs: shown.length, companies: per.size, most };
  } catch (error) {
    getLogger().warn('sign_in.open_jobs_unread', { err: error });
    return null;
  }
}
