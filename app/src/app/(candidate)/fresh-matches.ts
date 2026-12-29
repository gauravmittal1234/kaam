import { listMatches, type MatchList } from '@/modules/matching';
import { listAppliedRoleIds } from '@/modules/outreach';
import { getPitchIdsForRoles } from '@/modules/pitch';

export const ROLES_SHOWN = 8;
/** Pages of matches looked through for ones with no pitch yet. */
const PAGES_READ = 3;

/** The best matches with no pitch yet, best first, and the counts of the Jobs page. */
export async function freshMatches(
  userId: number,
  now: Date,
): Promise<{ counts: MatchList['counts']; fresh: MatchList['items'] }> {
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
  return { counts: list.counts, fresh };
}
