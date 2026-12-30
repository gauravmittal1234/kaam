import { errors } from '@/lib/errors';
import { getCatalogue } from '@/modules/job-search';
import { listMatchedRoles } from '@/modules/matching';
import { getAppliedForRoles, listPitches } from '@/modules/pitch';
import {
  getJobSources,
  listDuePeople,
  listPeopleWithProfile,
  savedFromText,
} from '@/modules/saved-jobs';
import { getFunnelView } from '@/modules/funnel';
import { isPerson, listNextSteps } from '@/modules/next-steps';
import { getRole } from '@/modules/roles';
import {
  LIMITS,
  type JobChoice,
  type MessageRequest,
  type MessageResponse,
  type PersonResponse,
  type SavePersonRequest,
  type TodayResponse,
} from './contract';
import { findInNetwork, isSameCompany, profileAddress, saveInNetwork, words } from './network';
import { listSavedRoles } from './queries';
import { jobOut, personOut } from './shape';

/** People beside the person's jobs, the words to write to them, and what waits today. */

const JOBS_TO_CHOOSE = 40;
const STEPS_SHOWN = 8;
const SAVED_SHOWN = 6;

/** Jobs the person can put somebody on or answer a form for: saved ones and applications. */
export async function listJobChoices(userId: number): Promise<JobChoice[]> {
  const [saved, pitches] = await Promise.all([listSavedRoles(userId), listPitches(userId)]);
  const jobs = new Map(saved.map((role) => [role.roleId, jobOut(role)]));
  for (const pitch of pitches) {
    if (!jobs.has(pitch.roleId))
      jobs.set(pitch.roleId, jobOut({ ...pitch, title: pitch.roleTitle }));
  }
  return [...jobs.values()].slice(0, JOBS_TO_CHOOSE);
}

/** Who has this profile address: in their network, and on their jobs. */
export async function lookUpPerson(
  userId: number,
  input: { profileUrl: string; company: string },
): Promise<PersonResponse> {
  const address = profileAddress(input.profileUrl);
  const person = await findInNetwork(userId, address);
  // What their profile says today, before what was kept of them once.
  const company = input.company.trim() || person?.companyName || '';
  const [on, matches, choices, catalogue] = await Promise.all([
    listPeopleWithProfile(userId, address),
    listMatchedRoles(userId),
    listJobChoices(userId),
    getCatalogue(),
  ]);
  const atTheirs = (role: { company: string }) =>
    company !== '' && isSameCompany(role.company, company);
  const open = catalogue.open
    .filter((job) => atTheirs({ company: job.companyName }))
    .map((job) => jobOut({ roleId: job.id, title: job.title, companyName: job.companyName }));
  const here = [
    ...new Map(
      [...[...choices, ...matches.map(jobOut)].filter(atTheirs), ...open].map(
        (job) => [job.roleId, job] as const,
      ),
    ).values(),
  ].slice(0, LIMITS.jobs);
  return {
    person: person && {
      id: person.id,
      name: person.name,
      companyName: person.companyName,
      position: person.position,
    },
    on: on.map((row) => ({
      ...personOut(row),
      job: jobOut({ roleId: row.roleId, title: row.roleTitle, companyName: row.companyName }),
    })),
    here,
    others: choices.filter((job) => !here.some(({ roleId }) => roleId === job.roleId)),
  };
}

export async function savePerson(
  userId: number,
  input: SavePersonRequest,
): Promise<PersonResponse> {
  await saveInNetwork(userId, input);
  return lookUpPerson(userId, { profileUrl: input.profileUrl, company: input.company });
}

/** The words to copy. The person sends them; Rolish and the panel never do. */
export async function writeMessage(
  userId: number,
  { name, relation, roleId }: MessageRequest,
): Promise<MessageResponse> {
  const role = roleId === null ? null : await getRole(roleId, userId);
  if (roleId !== null && !role) throw errors.notFound('That job is no longer in Rolish.');
  return words(name, relation, role && { title: role.title, companyName: role.companyName });
}

/** What waits, read from the same places as Home. */
export async function getToday(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<TodayResponse> {
  const [allSteps, people, saved, funnel] = await Promise.all([
    listNextSteps(userId, { now }),
    listDuePeople(userId, { now }),
    listSavedRoles(userId),
    getFunnelView(userId, { now }),
  ]);
  const steps = allSteps.filter((step) => !isPerson(step));
  const ids = saved.map((role) => role.roleId);
  const [applied, pitches, sources] = await Promise.all([
    getAppliedForRoles(userId, ids),
    listPitches(userId),
    getJobSources(userId, ids),
  ]);
  const begun = new Set(pitches.map((pitch) => pitch.roleId));
  const waiting = saved.filter(({ roleId }) => !applied.has(roleId) && !begun.has(roleId));
  return {
    week: { sent: funnel.weeks.at(-1)?.count ?? 0, goal: funnel.weeklyGoal },
    steps: steps
      .slice(0, STEPS_SHOWN)
      .map(({ key, icon, title, about, when, isUrgent, action, href }) => ({
        ...{ key, icon, title, about, when, isUrgent, action, href },
      })),
    moreSteps: Math.max(0, steps.length - STEPS_SHOWN),
    people: people.map((row) => ({
      ...personOut(row),
      job: jobOut({ roleId: row.roleId, title: row.roleTitle, companyName: row.companyName }),
    })),
    saved: waiting.slice(0, SAVED_SHOWN).map((role) => {
      const source = sources.get(role.roleId);
      return { ...jobOut(role), savedFrom: source ? savedFromText(source) : null };
    }),
    savedTotal: waiting.length,
  };
}
