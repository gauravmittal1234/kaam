import { listMatchedRoles } from '@/modules/matching';
import { listPitches } from '@/modules/pitch';
import {
  askedSkills,
  getResumeSettings,
  getResumeSource,
  reviewResume,
  type AimJob,
  type ResumeSettings,
} from '@/modules/resumes';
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
  const jobs = await Promise.all(
    ids.map((id) => readAimJob(userId, skills, id, applied.includes(id) ? 'applied' : 'fits')),
  );
  return jobs.filter((job) => job !== null);
}

async function readAimJob(
  userId: number,
  skills: string[],
  roleId: number,
  because: AimJob['because'],
): Promise<AimJob | null> {
  const role = await getRole(roleId, userId);
  // Writing to a company with no posting asks for nothing a resume could be set against.
  if (!role || role.provider === 'direct') return null;
  return {
    roleId: role.id,
    title: role.title,
    company: role.companyName,
    because,
    asks: askedSkills(`${role.title}\n${role.descriptionText}`, skills),
  };
}

/** The job a resume is aimed at now, if it is one and its posting can be read. */
export async function getAimedJob(
  userId: number,
  skills: string[],
  { review: { target } }: ResumeSettings,
): Promise<AimJob | null> {
  return target?.kind === 'job' ? readAimJob(userId, skills, target.roleId, 'fits') : null;
}

/** What the Review tab counts, for the parts of the Resume section that do not work it out. */
export async function countToImprove(userId: number): Promise<number> {
  const [source, settings] = await Promise.all([
    getResumeSource(userId),
    getResumeSettings(userId),
  ]);
  if (!source) return 0;
  const job = await getAimedJob(userId, source.skills, settings);
  return reviewResume({ source, settings, job, today: new Date() }).open.length;
}
