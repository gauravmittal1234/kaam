import { errors } from '@/lib/errors';
import { indiaDate } from '@/lib/india-time';
import { markApplied } from '@/modules/outreach';
import { listApplyPlaces } from '@/modules/roles';
import { getJobSources } from '@/modules/saved-jobs';
import { settleTask } from './lease';
import { applyLinkOf, whereText, type ApplyLink } from './list';
import { getJobToApply } from './prepare';
import { loadFinds } from './queries';
import { frontPageOf, siteOf } from './sites';

/** Where to apply for one job, and the person's word that they did. */

export async function getApplyLink(
  userId: number,
  roleId: number,
): Promise<(ApplyLink & { url: string; isExact: boolean; name: string }) | null> {
  const [[place], sources, finds] = await Promise.all([
    listApplyPlaces(userId, [roleId]),
    getJobSources(userId, [roleId]),
    loadFinds(userId),
  ]);
  if (!place) return null;
  const link = applyLinkOf(
    place,
    sources.get(roleId),
    finds.filter((find) => find.roleId === roleId),
  );
  const name = whereText(link);
  if (link.url) return { ...link, url: link.url, isExact: true, name };
  const site = link.site ? siteOf(link.site) : null;
  return site ? { ...link, url: frontPageOf(site), isExact: false, name } : null;
}

/** Yes, they applied: on the tracker from now on, like any application made elsewhere. */
export async function sayApplied(
  userId: number,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ pitchId: number }> {
  const [role, link] = await Promise.all([
    getJobToApply(userId, roleId),
    getApplyLink(userId, roleId),
  ]);
  if (!role) throw errors.notFound('That job was not found.');
  const applied = await markApplied(
    userId,
    { id: role.id, companyId: role.companyId },
    { on: indiaDate(now), site: link?.site ? link.name : 'the company’s page' },
    { now },
  );
  // Whatever stood in line for this job must not go out a second time.
  await settleTask(userId, roleId, 'applied', 'You said that you applied.', now);
  return applied;
}
