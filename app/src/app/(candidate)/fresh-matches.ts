import { listMatches, type MatchList } from '@/modules/matching';
import { listAppliedRoleIds } from '@/modules/outreach';
import { getPitchIdsForRoles } from '@/modules/pitch';
import { canStartToday, startableFirst, type PitchRoute } from '@/modules/pitch-routes';

export const ROLES_SHOWN = 8;
/** Pages of matches looked through for ones with no pitch yet. */
const PAGES_READ = 3;

/**
 * The best matches with no pitch yet, best first as on the Jobs page; those nothing can be
 * started for today come last. With how each can go, and the counts over all matches.
 */
export async function freshMatches(
  userId: number,
  now: Date,
): Promise<{
  counts: MatchList['counts'];
  fresh: MatchList['items'];
  routes: Map<number, PitchRoute>;
}> {
  const fresh: MatchList['items'] = [];
  const leaveOut = await listAppliedRoleIds(userId);
  let list = await listMatches(userId, {}, { now, leaveOut });
  for (let page = 1; ; page += 1) {
    const pitched = await getPitchIdsForRoles(
      userId,
      list.items.map((item) => item.roleId),
    );
    fresh.push(...list.items.filter((item) => !pitched.has(item.roleId)));
    const isEnough = fresh.length >= ROLES_SHOWN && fresh.some((item) => item.isCompanyReviewed);
    if (isEnough || page >= Math.min(list.pageCount, PAGES_READ)) break;
    list = await listMatches(userId, { page: page + 1 }, { now, leaveOut });
  }
  const { jobs, routes } = await startableFirst(userId, fresh, { now });
  return { counts: list.counts, fresh: jobs, routes };
}

/** Where the next pitch starts: on a job whose pitch can be used today, or else at the jobs. */
export async function nextPitchHref(userId: number, now: Date): Promise<string> {
  const { fresh, routes } = await freshMatches(userId, now);
  const next = fresh.find(
    (item) => item.isCompanyReviewed && canStartToday(routes.get(item.roleId)),
  );
  return next ? `/pitches/new?role=${next.roleId}` : '/matches';
}
