import { loadJobsById, getCatalogue, type CatalogueJob } from './catalogue';
import { filtersOn, type JobFilters, type OnFilter } from './filters';
import { NOBODY, searchJobs, type Counts } from './search';
import { loadFollows } from './store';

export interface OwnList {
  /** Those the filters leave, in no order of their own. */
  ids: number[];
  counts: Counts;
  on: (OnFilter & {
    /** How many there would be without this one. Counted only where nothing is left. */
    left: number | null;
  })[];
  /** The companies among all of them, before any filter. */
  companies: { value: string; label: string }[];
}

/**
 * The filters of all jobs over some of them: the matches of one person. `ids` were read as theirs,
 * so jobs only they can see may be among them; those are not in the catalogue and are read here.
 */
export async function filterOwnList(
  userId: number,
  ids: number[],
  filters: JobFilters,
  { now, levels }: { now: Date; levels: readonly string[] },
): Promise<OwnList> {
  const [{ byId }, follows] = await Promise.all([getCatalogue(now), loadFollows(userId)]);
  const listed = ids.flatMap((id) => byId.get(id) ?? []);
  const further = await loadJobsById(
    ids.filter((id) => !byId.has(id)),
    now,
  );
  const open: CatalogueJob[] = [...listed, ...further];
  const viewer = { ...NOBODY, followed: new Set(follows.map((each) => each.companyId)) };
  // The words were looked for already, and a person's own list has no "how far to look".
  const search = (change: Partial<JobFilters> = {}) =>
    searchJobs({ open }, { ...filters, ...change, q: '', isWorld: true, sort: 'newest' }, viewer, {
      now,
      inPostings: null,
    });
  const { jobs, counts } = search();
  const names = new Map(open.map((job) => [String(job.companyId), job.companyName]));
  const on = filtersOn(
    { ...filters, q: '' },
    {
      company: (id) => names.get(id) ?? 'A company',
      level: (level) => levels[Number(level)] ?? level,
    },
  ).map((each) => ({ ...each, left: jobs.length === 0 ? search(each.without).total : null }));
  return {
    ids: jobs.map((job) => job.id),
    counts,
    on,
    companies: [...names].map(([value, label]) => ({ value, label })),
  };
}
