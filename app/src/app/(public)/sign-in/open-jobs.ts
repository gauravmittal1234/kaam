import { isForEveryone } from '@/lib/job-boards';
import { getLogger } from '@/lib/logger';
import { getCompanyLogos } from '@/modules/companies';
import { getCatalogue, type CatalogueJob } from '@/modules/job-search';

/** Fewer than this says nothing good about Rolish, and the line is left out. */
const ENOUGH_JOBS = 100;
const NAMED = 3;
const MARKS = { least: 4, most: 5 };

export interface OpenJobs {
  jobs: number;
  companies: number;
  /** A few of the companies, the best known first. */
  names: string[];
  /** Their logos. Empty unless there are enough of them: a row of letters says nothing. */
  marks: { name: string; logo: string }[];
  /** One of them, for the picture. A true job: its own title, company and city. */
  one: { title: string; company: string; city: string; logo?: string } | null;
}

/** Names most people in India know come first. Any other company will do. */
const KNOWN_FIRST = ['Razorpay', 'Meesho', 'Paytm', 'CRED', 'Groww'];

/** A product job with a city and a title that fits on the card: the picture is about product work. */
function pictured(jobs: CatalogueJob[], logos: ReadonlyMap<number, string>): OpenJobs['one'] {
  const rank = (job: CatalogueJob) => {
    const at = KNOWN_FIRST.indexOf(job.companyName);
    return (at < 0 ? KNOWN_FIRST.length : at) + (logos.has(job.companyId) ? 0 : 10);
  };
  const job = jobs
    .filter(
      (one) => /\bproduct manager\b/i.test(one.title) && one.title.length <= 44 && one.cities[0],
    )
    .sort((a, b) => rank(a) - rank(b) || a.title.length - b.title.length || a.id - b.id)[0];
  return job
    ? {
        title: job.title,
        company: job.companyName,
        city: job.cities[0]!,
        logo: logos.get(job.companyId),
      }
    : null;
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
      (job) =>
        job.provider !== 'manual' &&
        isForEveryone(job.provider) &&
        (job.isInIndia || job.remote === 'india'),
    );
    if (shown.length < ENOUGH_JOBS) return null;
    const per = new Map<number, { name: string; jobs: number }>();
    for (const job of shown) {
      const one = per.get(job.companyId) ?? { name: job.companyName, jobs: 0 };
      one.jobs += 1;
      per.set(job.companyId, one);
    }
    const logos = await getCompanyLogos([...per.keys()]);
    const known = (name: string) => {
      const at = KNOWN_FIRST.indexOf(name);
      return at < 0 ? KNOWN_FIRST.length : at;
    };
    const ranked = [...per]
      .map(([id, { name, jobs }]) => ({ name, jobs, logo: logos.get(id) }))
      .sort((a, b) => known(a.name) - known(b.name) || b.jobs - a.jobs);
    const marks = ranked
      .flatMap(({ name, logo }) => (logo ? [{ name, logo }] : []))
      .slice(0, MARKS.most);
    return {
      jobs: shown.length,
      companies: per.size,
      names: ranked.slice(0, NAMED).map(({ name }) => name),
      marks: marks.length < MARKS.least ? [] : marks,
      one: pictured(shown, logos),
    };
  } catch (error) {
    getLogger().warn('sign_in.open_jobs_unread', { err: error });
    return null;
  }
}
