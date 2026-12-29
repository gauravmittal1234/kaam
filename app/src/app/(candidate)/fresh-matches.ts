import { getMatchReadiness, listMatches, type MatchList } from '@/modules/matching';
import { listOwnOffers } from '@/modules/offers';
import { listAppliedRoleIds } from '@/modules/outreach';
import { getPitchIdsForRoles } from '@/modules/pitch';
import { getTodaysPicks } from '@/modules/picks';
import { canStartToday, listPitchRoutes, type PitchRoute } from '@/modules/pitch-routes';

export const ROLES_SHOWN = 8;
/** Pages of matches looked through for ones with no pitch yet. */
const PAGES_READ = 3;

/**
 * The best matches with no pitch yet, in the very order of the Jobs page: this morning's picks,
 * then best first. One nothing can be started for today keeps its place, and its route says why.
 */
export async function freshMatches(
  userId: number,
  now: Date,
): Promise<{
  counts: MatchList['counts'];
  fresh: MatchList['items'];
  routes: Map<number, PitchRoute>;
  /** This morning's picks among them, by role. */
  picked: Set<number>;
  /** What to pitch for next: the best fit that can be started today, or else the best fit. */
  best: MatchList['items'][number] | null;
}> {
  const fresh: MatchList['items'] = [];
  const [leaveOut, offers] = await Promise.all([listAppliedRoleIds(userId), listOwnOffers(userId)]);
  // One they have an offer for, added by hand, has no pitch to know it by: its company and title do.
  const jobOf = (company: string, title: string) => `${company}|${title}`.trim().toLowerCase();
  const offered = new Set(offers.map((offer) => jobOf(offer.companyName, offer.roleTitle)));
  const isOffered = (item: MatchList['items'][number]) =>
    offered.has(jobOf(item.companyName, item.title));
  let list = await listMatches(userId, {}, { now, leaveOut });
  for (let page = 1; ; page += 1) {
    const pitched = await getPitchIdsForRoles(
      userId,
      list.items.map((item) => item.roleId),
    );
    fresh.push(...list.items.filter((item) => !pitched.has(item.roleId) && !isOffered(item)));
    const isEnough = fresh.length >= ROLES_SHOWN && fresh.some((item) => item.isCompanyReviewed);
    if (isEnough || page >= Math.min(list.pageCount, PAGES_READ)) break;
    list = await listMatches(userId, { page: page + 1 }, { now, leaveOut });
  }
  const today = (await getTodaysPicks(userId, { now })).map((pick) => pick.item);
  const pitched = await getPitchIdsForRoles(
    userId,
    today.map((item) => item.roleId),
  );
  const picks = today.filter((item) => !pitched.has(item.roleId) && !isOffered(item));
  const picked = new Set(picks.map((item) => item.roleId));
  const jobs = [...picks, ...fresh.filter((item) => !picked.has(item.roleId))];
  const routes = await listPitchRoutes(
    userId,
    jobs.map((item) => item.roleId),
    { now },
  );
  const reviewed = fresh.filter((item) => item.isCompanyReviewed);
  const best =
    reviewed.find((item) => canStartToday(routes.get(item.roleId))) ?? reviewed[0] ?? null;
  return { counts: list.counts, fresh: jobs, routes, picked, best };
}

/** Where the next pitch starts: on a job whose pitch can be used today, or else at the jobs. */
export async function nextPitchHref(userId: number, now: Date): Promise<string> {
  const { best, routes } = await freshMatches(userId, now);
  return best && canStartToday(routes.get(best.roleId))
    ? `/pitches/new?role=${best.roleId}`
    : '/matches';
}

/** The job the guided tour shows: the one Home suggests, or else the first there is. */
export async function bestJobId(userId: number, now = new Date()): Promise<number | null> {
  if ((await getMatchReadiness(userId)).status !== 'ready') return null;
  const { best, fresh } = await freshMatches(userId, now);
  return (best ?? fresh[0])?.roleId ?? null;
}
