import { filterOwnList, withKnownPlaces } from '@/modules/job-search';
import type { OwnFilters } from '@/modules/job-search/own-filters';
import { LEVEL_NAMES, listMatchIds } from '@/modules/matching';
import { listAppliedRoleIds } from '@/modules/outreach';

/** The candidate's own list with its filters on: which jobs are left, and what each choice finds. */
export async function ownListFor(userId: number, asked: OwnFilters, now = new Date()) {
  const filters = withKnownPlaces(asked);
  // A job with an application has its place on Applications. It is not offered here again; a
  // search still finds it, marked with how far it has got.
  const leaveOut = await listAppliedRoleIds(userId);
  const all = await listMatchIds(userId, { search: filters.q, leaveOut });
  const list = await filterOwnList(userId, all[filters.view] ?? [], filters, {
    now,
    levels: LEVEL_NAMES,
    others: Object.values(all).flat(),
  });
  return { ...list, filters, leaveOut };
}
