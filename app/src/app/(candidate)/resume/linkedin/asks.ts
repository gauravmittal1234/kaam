import { listMatchedRoles } from '@/modules/matching';
import { getPreferences } from '@/modules/profile';
import { countAsked, getResumeSource, type Demand, type Wanted } from '@/modules/resumes';
import { getRole } from '@/modules/roles';

/** Enough to see what comes up again and again. */
const MOST_READ = 20;

/** The jobs a person wants, and the skills that the open jobs that fit them ask for. */
export async function readAsks(userId: number): Promise<{ wanted: Wanted; demand: Demand }> {
  const [preferences, matches, source] = await Promise.all([
    getPreferences(userId),
    listMatchedRoles(userId),
    getResumeSource(userId),
  ]);
  const roles = await Promise.all(
    matches.slice(0, MOST_READ).map((match) => getRole(match.roleId, userId)),
  );
  return {
    wanted: { roles: preferences.roleTitles, places: preferences.locations },
    demand: countAsked(
      roles
        // Writing to a company with no posting asks for nothing.
        .filter((role) => role !== null && role.provider !== 'direct')
        .map((role) => `${role!.title}\n${role!.descriptionText}`),
      source?.skills ?? [],
    ),
  };
}
