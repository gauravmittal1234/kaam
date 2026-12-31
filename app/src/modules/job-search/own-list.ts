import { loadJobsById, getCatalogue, type CatalogueJob } from './catalogue';
import { filtersOn, type JobFilters, type OnFilter } from './filters';
import { NOBODY, searchJobs, type Counts } from './search';
import { loadFollows } from './store';

export interface OwnList {
  /** Those the filters leave, in no order of their own. */
  ids: number[];
  /** How many of the list in question that is: `ids` has those of the other lists too. */
  total: number;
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
 * The choices are counted in the list that is open. `others`: the ids of the lists beside it, so
 * that each of those can say how many the filters leave there.
 */
export async function filterOwnList(
  userId: number,
  ids: number[],
  filters: JobFilters,
  { now, levels, others = [] }: { now: Date; levels: readonly string[]; others?: number[] },
): Promise<OwnList> {
  const [{ byId }, follows] = await Promise.all([getCatalogue(now), loadFollows(userId)]);
  const every = [...new Set([...ids, ...others])];
  const further = await loadJobsById(
    every.filter((id) => !byId.has(id)),
    now,
  );
  const own = new Map(further.map((job) => [job.id, job]));
  const jobsOf = (some: number[]): CatalogueJob[] =>
    some.flatMap((id) => byId.get(id) ?? own.get(id) ?? []);
  const open = jobsOf(ids);
  const viewer = { ...NOBODY, followed: new Set(follows.map((each) => each.companyId)) };
  // The words were looked for already, and a person's own list has no "how far to look".
  const search = (change: Partial<JobFilters> = {}, jobs = open) =>
    searchJobs(
      { open: jobs },
      { ...filters, ...change, q: '', isWorld: true, sort: 'newest' },
      viewer,
      {
        now,
        inPostings: null,
      },
    );
  const { jobs, counts } = search();
  const isHere = new Set(ids);
  const beside = search({}, jobsOf(every.filter((id) => !isHere.has(id))));
  const names = new Map(open.map((job) => [String(job.companyId), job.companyName]));
  const on = filtersOn(
    { ...filters, q: '' },
    {
      company: (id) => names.get(id) ?? 'A company',
      level: (level) => levels[Number(level)] ?? level,
    },
  ).map((each) => ({ ...each, left: jobs.length === 0 ? search(each.without).total : null }));
  return {
    ids: [...jobs, ...beside.jobs].map((job) => job.id),
    total: jobs.length,
    counts,
    on,
    companies: [...names].map(([value, label]) => ({ value, label })),
  };
}
