import { createHash } from 'node:crypto';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { sqlPool } from '@/lib/db/tx';
import { indiaDate } from '@/lib/india-time';
import { readInput, typedText } from '@/lib/typed-text';
import { getAnswers } from '@/modules/panel';
import {
  askedSkills,
  drawResume,
  getResumeSettings,
  getResumeSource,
  makeResumeFile,
  profileText,
  withoutHidden,
  type AimJob,
  type FileKind,
  type MadeFile,
  type ResumeSource,
} from '@/modules/resumes';
import { getRole, ROLISH_PROVIDER, type RoleDetail } from '@/modules/roles';
import {
  claimRun,
  loadApplySettings,
  loadReady,
  putReady,
  setOpened,
  updateWords,
} from './queries';
import { skillsFirst } from './tailor';
import { loadTaskForRole } from './task-queries';
import {
  NOTE_MAX,
  RUNS_PER_DAY,
  storedResumeSchema,
  WHY_TYPED_MAX,
  type Change,
  type ReadyApplication,
} from './types';
import { mayAsk, NOTE_TASK, READY_TASK, writeCoverNote, writeResume } from './write';

/** Everything for one job, made ready. Nothing here sends, opens or fills in anything. */

/** What an approval is for: change a word of it, and it has to be approved again. */
const versionOf = (row: { stored: unknown; why: string; note: string }) => {
  const { resume } = storedResumeSchema.parse(row.stored);
  return createHash('sha256')
    .update(JSON.stringify([resume, row.why, row.note]))
    .digest('hex');
};

/** Nothing changes under an application that is in line or on its way. */
async function assertNotInLine(userId: number, roleId: number): Promise<void> {
  const task = await loadTaskForRole(sqlPool(), userId, roleId);
  if (task && ['approved', 'running', 'submitting'].includes(task.state)) {
    throw errors.conflict('This one is in line to be sent. Stop it first.');
  }
}

const keyOf = (source: ResumeSource) =>
  createHash('sha256').update(profileText(source)).digest('hex');

async function ownSource(userId: number): Promise<ResumeSource> {
  const [source, settings] = await Promise.all([
    getResumeSource(userId),
    getResumeSettings(userId),
  ]);
  if (!source) throw errors.conflict('Set up your profile first.');
  return withoutHidden(source, settings);
}

/** A job the caller may see, open, and applied for somewhere else than inside Rolish. */
export async function getJobToApply(userId: number, roleId: number): Promise<RoleDetail | null> {
  const role = await getRole(roleId, userId);
  return !role || role.provider === ROLISH_PROVIDER || role.provider === 'direct' ? null : role;
}

async function openJob(userId: number, roleId: number): Promise<RoleDetail> {
  const role = await getJobToApply(userId, roleId);
  if (!role) throw errors.notFound('That job was not found.');
  if (role.closedAt) throw errors.conflict('This job is closed.');
  return role;
}

/** The person's own skills that a post names. */
export async function listAskedOf(userId: number, role: RoleDetail): Promise<string[]> {
  const { skills } = await ownSource(userId);
  return askedSkills(role.descriptionText, skills).slice(0, 12);
}

const postOf = (role: RoleDetail) => ({
  title: role.title,
  company: role.companyName,
  description: role.descriptionText,
});

export async function getRunsLeft(userId: number, now = new Date()): Promise<number> {
  const { askedOn, askedCount } = await loadApplySettings(userId);
  return Math.max(0, RUNS_PER_DAY - (askedOn === indiaDate(now) ? askedCount : 0));
}

/** The AI, when there is budget and today's count allows it. The count is taken before the call. */
const mayWrite = async (userId: number, task: string, now: Date) =>
  (await mayAsk(task)) && (await claimRun(userId, indiaDate(now), RUNS_PER_DAY));

/** Make the resume and the short answer for one job, or make them again. */
export async function prepareJob(
  userId: number,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ madeBy: 'ai' | 'own' }> {
  const [role, source] = await Promise.all([openJob(userId, roleId), ownSource(userId)]);
  await assertNotInLine(userId, roleId);
  const written = (await mayWrite(userId, READY_TASK, now))
    ? await writeResume(source, postOf(role))
    : null;
  // Without the AI: their own words, with the skills that the post names in front.
  const resume = written?.resume ?? {
    ...source,
    skills: skillsFirst(source.skills, askedSkills(role.descriptionText, source.skills)),
  };
  const changes: Change[] = written?.changes ?? [];
  const why = written?.why || (await getAnswers(userId, roleId, { now })).why?.text || '';
  const madeBy = written ? 'ai' : 'own';
  await putReady(
    userId,
    {
      roleId,
      stored: { resume, changes },
      sourceKey: keyOf(source),
      madeBy,
      why: why.slice(0, WHY_TYPED_MAX),
    },
    now,
  );
  return { madeBy };
}

export async function getReady(userId: number, roleId: number): Promise<ReadyApplication | null> {
  const [row, source] = await Promise.all([loadReady(userId, roleId), ownSource(userId)]);
  const stored = storedResumeSchema.safeParse(row?.stored);
  if (!row || !stored.success) return null;
  return {
    ...stored.data,
    madeBy: row.madeBy,
    why: row.why,
    note: row.note,
    isOpened: row.openedAt !== null,
    version: versionOf(row),
    isOld: row.sourceKey !== keyOf(source),
  };
}

const wordsSchema = z.object({
  why: typedText(WHY_TYPED_MAX, 'the answer').optional(),
  note: typedText(NOTE_MAX, 'the cover note').optional(),
});

export async function saveWords(userId: number, roleId: number, input: unknown): Promise<void> {
  const words = readInput(wordsSchema, input);
  await assertNotInLine(userId, roleId);
  if (!(await updateWords(userId, roleId, words, new Date()))) {
    throw errors.notFound('That job is not ready yet.');
  }
}

/** Only when somebody asks for it: most forms have no room for one. */
export async function makeNote(
  userId: number,
  roleId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ note: string }> {
  const [role, source, ready] = await Promise.all([
    openJob(userId, roleId),
    ownSource(userId),
    getReady(userId, roleId),
  ]);
  if (!ready) throw errors.conflict('Get this job ready first.');
  await assertNotInLine(userId, roleId);
  const written = (await mayWrite(userId, NOTE_TASK, now))
    ? await writeCoverNote(source, postOf(role))
    : null;
  const body =
    written ??
    [
      `I am applying for the ${role.title} role at ${role.companyName}.`,
      ready.why,
      'I would be glad to talk.',
    ]
      .filter(Boolean)
      .join('\n\n');
  const note = `Hello,\n\n${body}\n\nRegards,\n${source.fullName}`.slice(0, NOTE_MAX);
  await updateWords(userId, roleId, { note }, now);
  return { note };
}

/** They pressed "Open and apply". From now on the list asks whether they did. */
export async function noteOpened(userId: number, roleId: number, now = new Date()): Promise<void> {
  await openJob(userId, roleId);
  await setOpened(userId, roleId, now);
}
export async function noteNotApplied(userId: number, roleId: number): Promise<void> {
  await setOpened(userId, roleId, null);
}

async function madeFor(userId: number, roleId: number) {
  const role = await getJobToApply(userId, roleId);
  const ready = role ? await getReady(userId, roleId) : null;
  if (!role || !ready) return null;
  const aim: AimJob = {
    roleId,
    title: role.title,
    company: role.companyName,
    because: 'fits',
    asks: askedSkills(role.descriptionText, ready.resume.skills),
  };
  return { aim, made: { source: ready.resume, company: role.companyName } };
}

export async function makeReadyFile(
  userId: number,
  roleId: number,
  kind: FileKind,
): Promise<MadeFile | null> {
  const ready = await madeFor(userId, roleId);
  return ready && makeResumeFile(userId, kind, ready.aim, ready.made);
}

/** The same pages as the file, for the screen where the person reads them. */
export async function drawReady(userId: number, roleId: number) {
  const ready = await madeFor(userId, roleId);
  const drawn = ready && (await drawResume(userId, ready.aim, ready.made));
  return (
    drawn && {
      layout: drawn.layout,
      accent: drawn.settings.accent,
      photo: drawn.photo ? '/api/resume/photo' : null,
    }
  );
}
