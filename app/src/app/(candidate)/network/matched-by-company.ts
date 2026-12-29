import { listMatchedRoles } from '@/modules/matching';
import { listAppliedRoleIds } from '@/modules/outreach';

/**
 * The candidate's matched jobs, one entry a company, best job first. A job already applied to is
 * left out: a word put in before applying is what these are for.
 */
export async function matchedByCompany(userId: number) {
  const [matched, applied] = await Promise.all([
    listMatchedRoles(userId),
    listAppliedRoleIds(userId),
  ]);
  const byCompany = new Map<number, typeof matched>();
  for (const role of matched) {
    if (applied.includes(role.roleId)) continue;
    byCompany.set(role.companyId, [...(byCompany.get(role.companyId) ?? []), role]);
  }
  return byCompany;
}
