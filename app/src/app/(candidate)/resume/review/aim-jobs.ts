import { listMatchedRoles } from '@/modules/matching';
import { listPitches } from '@/modules/pitch';
import { askedSkills, type AimJob } from '@/modules/resumes';
import { getRole } from '@/modules/roles';

const MOST_APPLIED = 4;
const MOST_FITTING = 8;

/**
 * The jobs a person can aim their resume at: the ones they went for, then the ones they saved
 * or that fit. `chosen` is always among them while its posting can be read.
 */
export async function listAimJobs(
  userId: number,
  skills: string[],
  chosen: number | null,
): Promise<AimJob[]> {
  const [pitches, matches] = await Promise.all([listPitches(userId), listMatchedRoles(userId)]);
  const applied = pitches
    .filter((pitch) => pitch.sentAt !== null || pitch.selfSent !== null)
    .slice(0, MOST_APPLIED)
    .map((pitch) => pitch.roleId);
  const fitting = matches
    .map((match) => match.roleId)
    .filter((id) => !applied.includes(id))
    .slice(0, MOST_FITTING);
  const ids = [...new Set([...applied, ...fitting, ...(chosen === null ? [] : [chosen])])];
  const roles = await Promise.all(ids.map((id) => getRole(id, userId)));
  return (
    roles
      .filter((role) => role !== null)
      // Writing to a company with no posting asks for nothing a resume could be set against.
      .filter((role) => role.provider !== 'direct')
      .map((role) => ({
        roleId: role.id,
        title: role.title,
        company: role.companyName,
        because: applied.includes(role.id) ? ('applied' as const) : ('fits' as const),
        asks: askedSkills(`${role.title}\n${role.descriptionText}`, skills),
      }))
  );
}
