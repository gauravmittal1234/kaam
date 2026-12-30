import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { indiaClock, indiaDate, writeDay } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { readInput } from '@/lib/typed-text';
import {
  describeProfileFile,
  getResumeSource,
  makeProfileFile,
  type MadeFile,
} from '@/modules/resumes';
import { getPorts } from '@/ports/registry';
import { forEveryone } from './everyone';
import { sweep, withQueue } from './lease';
import { getJobToApply, getReady } from './prepare';
import * as p from './profile-queries';
import { PROFILE_RESUME_MAX_BYTES } from './runner-contract';
import { RESUME_WORDING } from './runner-sites';
import { hasLiveLease, loadChoices, loadTasks, type TaskRecord } from './task-queries';

/**
 * Naukri sends the resume on the person's own profile there. With their yes, the one made for a
 * job goes on it before that application, and their usual one goes back when the line is empty.
 * What is here: their choice, their usual file, and the two files. The order of things on
 * Naukri is in `queue.ts`.
 */

export const UNCLEAR_MS = 24 * 3_600_000;

/** They tried one update and have not said yet that they looked. It goes back after a day anyway. */
export const isLookedAt = ({ trial, triedAt }: p.ProfileResume, now: Date): boolean =>
  trial === 'there' && now.getTime() - (triedAt?.getTime() ?? 0) < UNCLEAR_MS;

/**
 * Whether the application whose resume is on the profile still needs it. One that ended without
 * a word from Naukri keeps it until the person has looked, or a day has gone by.
 */
export function isStillNeeded(task: TaskRecord | null | undefined, now: Date): boolean {
  if (!task) return false;
  switch (task.state) {
    case 'running':
    case 'submitting':
      return true;
    case 'needs_you':
      // The form is on another site, and nothing went to Naukri.
      return task.resumed || task.reason !== 'other_site';
    case 'unconfirmed':
      return now.getTime() - (task.finishedAt?.getTime() ?? 0) < UNCLEAR_MS;
    case 'approved':
      return task.resumed;
    default:
      return false;
  }
}

// --- the choice --------------------------------------------------------------------

export const resumeChoiceSchema = z.object({
  mode: z.enum(['update', 'leave'], 'Choose what happens to your Naukri resume.'),
  /** `file`: the one they have uploaded before. */
  usual: z.enum(['rolish', 'file']).nullable(),
  version: z.string().max(20),
});

/** Inside the queue's own transaction, together with the switch for Naukri. */
export async function putResumeChoice(
  tx: Sql,
  userId: number,
  choice: z.infer<typeof resumeChoiceSchema>,
  now: Date,
): Promise<void> {
  if (choice.version !== RESUME_WORDING.version) {
    throw errors.conflict('This text has changed. Load the page again and read it once more.');
  }
  const known = await p.loadProfileResume(tx, userId);
  if (choice.mode === 'update') {
    if (choice.usual === null || (choice.usual === 'file' && !known.usualKey)) {
      throw errors.validation('Choose the resume that goes back on Naukri afterwards.');
    }
    await p.putUsualKind(tx, userId, choice.usual, now);
  }
  await p.putMode(tx, userId, choice.mode, choice.version, now);
}

export async function saveNaukriResume(
  userId: number,
  input: unknown,
  now = new Date(),
): Promise<void> {
  const choice = readInput(resumeChoiceSchema, input);
  await withQueue(userId, now, (tx) => putResumeChoice(tx, userId, choice, now));
}

/** The file they use on Naukri now. Rolish cannot fetch it from there. */
export async function saveUsualFile(
  userId: number,
  file: { name: string; bytes: Uint8Array },
  now = new Date(),
): Promise<{ name: string }> {
  const { bytes } = file;
  if (Buffer.from(bytes.subarray(0, 5)).toString('latin1') !== '%PDF-') {
    throw errors.validation('Choose a PDF file.');
  }
  if (bytes.length >= PROFILE_RESUME_MAX_BYTES) {
    throw errors.validation('Naukri takes files under 2 MB. Choose a smaller one.');
  }
  const base = file.name
    .replace(/\.pdf$/i, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  const name = `${base || 'Resume'}.pdf`;
  const { storage } = getPorts();
  const key = `apply-resumes/${userId}/${randomBytes(16).toString('hex')}.pdf`;
  await storage.put(key, bytes, { contentType: 'application/pdf' });
  let old: string | null = null;
  try {
    await withQueue(userId, now, async (tx) => {
      if (!(await p.holdAccount(tx, userId))) throw errors.notFound('That account was not found.');
      old = (await p.loadProfileResume(tx, userId)).usualKey;
      await p.putUsualFile(tx, userId, { key, name }, now);
    });
  } catch (error) {
    await discard(key);
    throw error;
  }
  if (old) await discard(old);
  return { name };
}
const discard = (key: string) =>
  getPorts()
    .storage.remove(key)
    .catch((err: unknown) => getLogger().error('apply.usual_file_not_removed', { err }));

// --- the files ---------------------------------------------------------------------

/**
 * "Asha-Sample-Resume-31Dec-154612.pdf": the clock in India when a browser was given the file. The
 * page shows the name and the day, so two on one day can be told apart. It says nothing of a job.
 */
export function uploadName(name: string, at: Date | null): string {
  if (!at) return name;
  const [, day, month] = writeDay(indiaDate(at)).split(' ');
  const seconds = String(at.getUTCSeconds()).padStart(2, '0');
  const time = indiaClock(at).slice(11).replace(':', '') + seconds;
  return name.replace(/\.pdf$/i, '') + `-${day}${month}-${time}.pdf`;
}

type VersionedFile = MadeFile & { version: string };

/** The resume of one job as everybody may read it, and the lines that were left out for that. */
async function openCopy(userId: number, roleId: number) {
  const [role, ready] = await Promise.all([
    getJobToApply(userId, roleId),
    getReady(userId, roleId),
  ]);
  return role && ready ? forEveryone(ready.resume, role.companyName) : null;
}
export const listLeftOut = async (userId: number, roleId: number): Promise<string[]> =>
  (await openCopy(userId, roleId))?.leftOut ?? [];

export async function describeJobFile(userId: number, roleId: number) {
  const copy = await openCopy(userId, roleId);
  return copy && describeProfileFile(userId, copy.resume);
}
export async function makeJobFile(userId: number, roleId: number): Promise<VersionedFile | null> {
  const copy = await openCopy(userId, roleId);
  return copy && makeProfileFile(userId, copy.resume, PROFILE_RESUME_MAX_BYTES);
}

const versionOfKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** For one update alone: their resume in Rolish, which names no job. */
export const describeTrial = (userId: number) => describeProfileFile(userId, null);

/** Which file goes back, without making it. */
export async function describeUsual(userId: number, resume: p.ProfileResume) {
  if (resume.usualKind === 'file' && resume.usualKey) {
    return { name: resume.usualName ?? 'Resume.pdf', version: versionOfKey(resume.usualKey) };
  }
  return resume.usualKind === 'rolish' ? describeProfileFile(userId, null) : null;
}
export async function makeUsualFile(userId: number): Promise<VersionedFile | null> {
  return makeUsual(userId, await p.loadProfileResume(sqlPool(), userId));
}
/** The file that a browser puts there now: the one they try, or their usual one. */
export const makeRestoreFile = (userId: number, resume: p.ProfileResume) =>
  resume.trial === 'asked'
    ? makeProfileFile(userId, null, PROFILE_RESUME_MAX_BYTES)
    : makeUsual(userId, resume);
async function makeUsual(userId: number, resume: p.ProfileResume): Promise<VersionedFile | null> {
  if (resume.usualKind === 'file' && resume.usualKey) {
    const bytes = await getPorts().storage.get(resume.usualKey);
    const about = await describeUsual(userId, resume);
    return bytes && about && { ...about, type: 'application/pdf', bytes };
  }
  return resume.usualKind === 'rolish'
    ? makeProfileFile(userId, null, PROFILE_RESUME_MAX_BYTES)
    : null;
}

// --- for the screens ----------------------------------------------------------------

export interface NaukriResumeView {
  mode: p.ResumeMode | null;
  chosenAt: Date | null;
  usual: 'rolish' | 'file' | null;
  /** The file they uploaded, kept also while the one in Rolish is chosen. */
  fileName: string | null;
  /** The name that the resume for a job has on the profile, before the moment of its upload. */
  jobFileName: string;
  /**
   * `usual`: as far as we know theirs is there. `job`: one made for a job is, or may be.
   * `failed`: the usual one could not be put back, and the person has to.
   */
  state: 'usual' | 'job' | 'failed';
  putBackAt: Date | null;
  /** What Naukri showed when it went back. Null: the person said so. */
  putBackShown: string | null;
  /** One update alone, to see that it works. */
  trial: 'asked' | 'there' | 'failed' | null;
  triedShown: string | null;
  /** A browser is at the profile right now. */
  isRunning: boolean;
  /** The application whose resume is there and that is not over. */
  heldBy: { taskId: number; roleId: number } | null;
}

export async function getNaukriResume(userId: number, now = new Date()): Promise<NaukriResumeView> {
  await sweep(userId, now);
  const [resume, tasks, choices, source] = await Promise.all([
    p.loadProfileResume(sqlPool(), userId),
    loadTasks(userId),
    loadChoices(sqlPool(), userId),
    getResumeSource(userId),
  ]);
  const holder = tasks.find(({ id }) => id === resume.taskId);
  const isHeld = resume.jobSince !== null && isStillNeeded(holder, now);
  const isBlocked = choices.some(
    ({ site, offReason }) => site === 'naukri' && offReason === 'blocked',
  );
  const isStuck = resume.failedReason !== null || (isBlocked && !isHeld);
  return {
    mode: resume.mode,
    chosenAt: resume.chosenAt,
    usual: resume.usualKind,
    fileName: resume.usualName,
    jobFileName: source ? ((await describeProfileFile(userId, source))?.name ?? '') : '',
    state: resume.jobSince === null ? 'usual' : isStuck ? 'failed' : 'job',
    putBackAt: resume.putBackAt,
    putBackShown: resume.putBackShown,
    trial: resume.trial,
    triedShown: resume.triedShown,
    isRunning: resume.leasedBy !== null,
    heldBy: isHeld && holder ? { taskId: holder.id, roleId: holder.roleId } : null,
  };
}

/** "Update my Naukri resume now", with no application, to see that it works. */
export async function askTrial(userId: number, now = new Date()): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const resume = await p.loadProfileResume(tx, userId);
    if (resume.trial === 'asked') return;
    const naukri = (await loadChoices(tx, userId)).find(({ site }) => site === 'naukri');
    if (!naukri || naukri.offReason) throw errors.conflict('Turn Naukri on first.');
    if (resume.mode !== 'update') {
      throw errors.conflict('Choose first that Rolish may update your Naukri resume.');
    }
    if (resume.trial !== 'failed' && resume.jobSince !== null) {
      throw errors.conflict(
        'Another resume is on your profile now. Your usual one goes back first.',
      );
    }
    if (await hasLiveLease(tx, userId)) {
      throw errors.conflict('An application is on its way. Try it when that one is done.');
    }
    await p.setTrial(tx, userId, 'asked', now);
  });
}

/** "Put my usual one back" after it, or "Never mind" before a browser had it. */
export async function endTrial(userId: number, now = new Date()): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const resume = await p.loadProfileResume(tx, userId);
    if (resume.leasedBy !== null) throw errors.conflict('Rolish is at your profile right now.');
    if (resume.trial !== null) await p.setTrial(tx, userId, null, now);
  });
}

/** "I put it back myself", or "Try again". */
export async function settleRestore(
  userId: number,
  isDone: boolean,
  now = new Date(),
): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const resume = await p.loadProfileResume(tx, userId);
    if (resume.jobSince === null) return;
    if (resume.leasedBy !== null) throw errors.conflict('Rolish is putting it back right now.');
    if (isDone) return p.markPutBack(tx, userId, null, now);
    const naukri = (await loadChoices(tx, userId)).find(({ site }) => site === 'naukri');
    if (naukri?.offReason === 'blocked') {
      throw errors.conflict('Naukri told Rolish to stop. Turn Naukri on again first.');
    }
    await p.setRestoreFailure(tx, userId, null, now);
  });
}
