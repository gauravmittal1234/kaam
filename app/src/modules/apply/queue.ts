import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { sqlPool, type Sql } from '@/lib/db/tx';
import { errors } from '@/lib/errors';
import { fromIndiaClock, indiaDate } from '@/lib/india-time';
import { getLogger } from '@/lib/logger';
import { readInput, typedText } from '@/lib/typed-text';
import { getCompany } from '@/modules/companies';
import { markApplied } from '@/modules/outreach';
import { listPitches } from '@/modules/pitch';
import type { MadeFile } from '@/modules/resumes';
import { listApplyPlaces } from '@/modules/roles';
import { getJobSources } from '@/modules/saved-jobs';
import { getFormFields } from './answers';
import { settleTask, sweep, withQueue } from './lease';
import { runnerLinkOf } from './list';
import { getJobToApply, getReady, makeReadyFile } from './prepare';
import { loadFinds } from './queries';
import {
  LEASE_MS,
  RUNNER_SITES,
  type FormQuestion,
  type Need,
  type NextTask,
  type Report,
  type RunnerSite,
  type TaskState,
} from './runner-contract';
import { CHOICES, groupOf, RUNNER, type ChoiceGroup } from './runner-sites';
import * as q from './task-queries';

/**
 * Applications that a person approved, sent one at a time by the runner in their own browser.
 * Three rules hold here, whatever a browser says: nothing leaves without an approval of exactly
 * these words, one application is with one browser only, and after the last press it is never
 * tried a second time. Nothing of a site's sign-in ever comes here.
 */

/** Long enough for a site to answer the last press. */
const ANSWER_MS = 3 * 60_000;
export const MOST_APPROVED_AT_ONCE = 25;

const dayStart = (now: Date) => fromIndiaClock(`${indiaDate(now)}T00:00`)!;
const siteName = (site: RunnerSite) =>
  site === 'naukri' ? RUNNER.naukri.name : 'the company’s page';

/** The form for one job, with the address of a Greenhouse form that a company shows on its own site. */
async function formOf(
  userId: number,
  roleId: number,
): Promise<{ site: RunnerSite; url: string } | null> {
  const [[place], sources, finds] = await Promise.all([
    listApplyPlaces(userId, [roleId]),
    getJobSources(userId, [roleId]),
    loadFinds(userId),
  ]);
  if (!place) return null;
  const mine = finds.filter((find) => find.roleId === roleId);
  const link = runnerLinkOf(place, sources.get(roleId), mine, null);
  if (!link || link.url) return link as { site: RunnerSite; url: string } | null;
  const board = (await getCompany(place.companyId))?.board;
  if (board?.provider !== 'greenhouse') return null;
  const made = runnerLinkOf(place, sources.get(roleId), mine, board.token);
  return made?.url ? { site: made.site, url: made.url } : null;
}

/** Sent already, with a pitch or on a site: it is not to go out again. */
async function isDone(userId: number, roleId: number): Promise<boolean> {
  return (await listPitches(userId)).some(
    (pitch) => pitch.roleId === roleId && Boolean(pitch.applied || pitch.selfSent || pitch.sentAt),
  );
}

// --- the choice for each site --------------------------------------------------------

export interface SendingChoice {
  group: ChoiceGroup;
  isOn: boolean;
  chosenAt: Date | null;
  /** The site said stop. */
  isBlocked: boolean;
  sentToday: number;
  perDay: number;
}

export async function listChoices(userId: number, now = new Date()): Promise<SendingChoice[]> {
  const [choices, sent] = await Promise.all([
    q.loadChoices(sqlPool(), userId),
    q.countSubmitted(userId, dayStart(now)),
  ]);
  return (Object.keys(CHOICES) as ChoiceGroup[]).map((group) => {
    const { sites } = CHOICES[group];
    const mine = choices.filter(({ site }) => sites.includes(site));
    return {
      group,
      isOn: mine.length > 0 && mine.some(({ offReason }) => offReason === null),
      chosenAt: mine[0]?.chosenAt ?? null,
      isBlocked: mine.some(({ offReason }) => offReason === 'blocked'),
      sentToday: sites.reduce((sum, site) => sum + (sent.get(site) ?? 0), 0),
      perDay: Math.max(...sites.map((site) => RUNNER[site].perDay)),
    };
  });
}

const groupSchema = z.enum(['company', 'naukri'], 'Choose the site.');
const choiceSchema = z.object({ group: groupSchema, version: z.string().max(20) });

/** "Apply for me here", with the day and the words they read. */
export async function allowSite(userId: number, input: unknown, now = new Date()): Promise<void> {
  const { group, version } = readInput(choiceSchema, input);
  const choice = CHOICES[group];
  if (version !== choice.version) {
    throw errors.conflict('This text has changed. Load the page again and read it once more.');
  }
  await withQueue(userId, now, async (tx) => {
    for (const site of choice.sites) await q.putChoice(tx, userId, site, choice.version, now);
  });
}

/** Off again. What stands in line for it is taken out. */
export async function forbidSite(userId: number, input: unknown, now = new Date()): Promise<void> {
  const { sites } = CHOICES[readInput(groupSchema, input)];
  await withQueue(userId, now, async (tx) => {
    for (const site of sites) await q.turnSiteOff(tx, userId, site, 'person', now);
  });
  for (const task of await q.loadTasks(userId)) {
    if (sites.includes(task.site) && ['approved', 'running'].includes(task.state)) {
      await stopTask(userId, task.id, now);
    }
  }
}

// --- approving, and what follows ----------------------------------------------------

const approveSchema = z.object({
  jobs: z
    .array(z.object({ roleId: z.number().int().positive(), version: z.string().length(64) }))
    .min(1, 'Choose a job.')
    .max(MOST_APPROVED_AT_ONCE, `Send at most ${MOST_APPROVED_AT_ONCE} at once.`),
});

/** Yes to exactly what they read, for each of these jobs. All of them go in line, or none. */
export async function approveJobs(
  userId: number,
  input: unknown,
  now = new Date(),
): Promise<{ approved: number }> {
  const { jobs } = readInput(approveSchema, input);
  const checked: { roleId: number; version: string; site: RunnerSite; url: string }[] = [];
  for (const { roleId, version } of jobs) {
    const [role, ready, form] = await Promise.all([
      getJobToApply(userId, roleId),
      getReady(userId, roleId),
      formOf(userId, roleId),
    ]);
    if (!role) throw errors.notFound('That job was not found.');
    if (role.closedAt) throw errors.conflict(`${role.title} is closed.`);
    if (!ready) throw errors.conflict(`Get ${role.title} ready first.`);
    if (ready.version !== version) {
      throw errors.conflict(`${role.title} has changed since you read it. Look at it again.`);
    }
    if (!form) throw errors.conflict(`Rolish cannot send ${role.title}. Open it to apply.`);
    if (await isDone(userId, roleId))
      throw errors.conflict(`You already applied for ${role.title}.`);
    checked.push({ roleId, version, ...form });
  }
  await withQueue(userId, now, async (tx) => {
    const on = (await q.loadChoices(tx, userId)).filter(({ offReason }) => offReason === null);
    for (const job of checked) {
      if (!on.some(({ site }) => site === job.site)) {
        const { name } = CHOICES[groupOf(job.site)];
        throw errors.conflict(`Allow Rolish to apply on ${name} first.`);
      }
      const known = await q.loadTaskForRole(tx, userId, job.roleId);
      if (known?.state === 'unconfirmed') {
        throw errors.conflict('Say first whether the last one went through.');
      }
      if (known?.state === 'applied') throw errors.conflict('That application has gone out.');
      if (known && ['approved', 'running', 'submitting'].includes(known.state)) continue;
      await q.putApproved(tx, userId, job, now);
    }
  });
  return { approved: checked.length };
}

const ownTask = async (tx: Sql, userId: number, id: number) => {
  const task = await q.loadTask(tx, userId, id);
  if (!task) throw errors.notFound('That application was not found.');
  return task;
};

export async function stopTask(userId: number, id: number, now = new Date()): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const task = await ownTask(tx, userId, id);
    if (task.state === 'submitting') {
      throw errors.conflict('It is being sent right now, so it is too late to stop it.');
    }
    if (['approved', 'running', 'needs_you'].includes(task.state)) {
      await q.endLease(tx, userId, id, { state: 'stopped' }, now);
    }
  });
}

/** How the same question is known again: small letters, no signs. */
export const questionKey = (question: string) =>
  question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 300);

const answersSchema = z.object({
  answers: z
    .array(
      z.object({
        question: z.string().max(500),
        answer: typedText(1000, 'your answer').pipe(z.string().min(1, 'Answer every question.')),
        /** Use it again when another form asks the same. */
        isKept: z.boolean(),
      }),
    )
    .max(30),
});

/** What the form asked, answered by the person. It goes back in line with the same approval. */
export async function answerTask(
  userId: number,
  id: number,
  input: unknown,
  now = new Date(),
): Promise<void> {
  const { answers } = readInput(answersSchema, input);
  await withQueue(userId, now, async (tx) => {
    const task = await ownTask(tx, userId, id);
    if (task.state !== 'needs_you') throw errors.conflict('This one does not wait for you now.');
    const given = task.questions.map(({ question, options }) => {
      const found = answers.find((one) => questionKey(one.question) === questionKey(question));
      if (!found) throw errors.validation('Answer every question.');
      if (options?.length && !options.includes(found.answer)) {
        throw errors.validation('Choose one of the answers that the form offers.');
      }
      return { question, answer: found.answer, isKept: found.isKept };
    });
    if (task.reason === 'blocked') await assertOn(tx, userId, task.site);
    for (const { question, answer, isKept } of given) {
      const key = questionKey(question);
      if (isKept && key) await q.putSavedAnswer(tx, userId, key, { question, answer }, now);
    }
    const own = new Map(task.answers.map((one) => [questionKey(one.question), one]));
    for (const { question, answer } of given) own.set(questionKey(question), { question, answer });
    await q.requeue(tx, userId, id, [...own.values()], now);
  });
}
async function assertOn(tx: Sql, userId: number, site: RunnerSite): Promise<void> {
  const choice = (await q.loadChoices(tx, userId)).find((one) => one.site === site);
  if (!choice || choice.offReason !== null) {
    throw errors.conflict(`Rolish is off for ${RUNNER[site].name}. Turn it on first.`);
  }
}

/** The site never said whether it has it. The person looked there. */
export async function settleUnconfirmed(
  userId: number,
  id: number,
  hasGone: boolean,
  now = new Date(),
): Promise<void> {
  const task = await withQueue(userId, now, (tx) => ownTask(tx, userId, id));
  if (task.state !== 'unconfirmed') throw errors.conflict('This one is settled already.');
  if (hasGone) await putOnTracker(userId, task, now);
  await settleTask(
    userId,
    task.roleId,
    hasGone ? 'applied' : 'stopped',
    hasGone ? 'You looked and it was there.' : null,
    now,
  );
}

export interface TaskView {
  id: number;
  roleId: number;
  title: string;
  company: string;
  site: RunnerSite;
  state: TaskState;
  reason: Need | null;
  /** With what they answered to the same question before. */
  questions: (FormQuestion & { known: string })[];
  url: string;
  proof: string | null;
}

/** Everything in line, on its way, or waiting for the person, and what ended lately. */
export async function listTasks(userId: number, now = new Date()): Promise<TaskView[]> {
  await sweep(userId, now);
  const [tasks, saved] = await Promise.all([
    q.loadTasks(userId),
    q.loadSavedAnswers(sqlPool(), userId),
  ]);
  const known = new Map(saved.map(({ question, answer }) => [questionKey(question), answer]));
  const since = now.getTime() - 14 * 24 * 3_600_000;
  const shown = tasks.filter(
    (task) => task.state !== 'stopped' && (!task.finishedAt || task.finishedAt.getTime() > since),
  );
  const views = await Promise.all(
    shown.slice(0, 60).map(async (task) => {
      const role = await getJobToApply(userId, task.roleId);
      if (!role) return null;
      const { id, roleId, site, state, reason, url, proof } = task;
      const questions = task.questions.map((one) => ({
        ...one,
        known: known.get(questionKey(one.question)) ?? '',
      }));
      const named = { title: role.title, company: role.companyName };
      return { id, roleId, ...named, site, state, reason, questions, url, proof };
    }),
  );
  return views.filter((view) => view !== null);
}

export const listSavedAnswers = (userId: number) => q.loadSavedAnswers(sqlPool(), userId);
export const removeSavedAnswer = (userId: number, question: string) =>
  q.deleteSavedAnswer(userId, questionKey(question));

// --- the runner --------------------------------------------------------------------

/** What may still go out, as a browser needs it. Null: it must not, and is taken out of line. */
async function payloadOf(
  userId: number,
  task: q.TaskRecord,
): Promise<Omit<NextTask, 'leaseUntil'> | null> {
  const [role, ready, form] = await Promise.all([
    getJobToApply(userId, task.roleId),
    getReady(userId, task.roleId),
    formOf(userId, task.roleId),
  ]);
  if (!role || role.closedAt || !ready || ready.version !== task.version || !form) return null;
  if (await isDone(userId, task.roleId)) return null;
  const [{ fields, name }, saved] = await Promise.all([
    getFormFields(userId),
    q.loadSavedAnswers(sqlPool(), userId),
  ]);
  const own = new Set(task.answers.map(({ question }) => questionKey(question)));
  return {
    id: task.id,
    site: task.site,
    url: task.url,
    title: role.title,
    company: role.companyName,
    resume: { name, url: `${getConfig().appUrl}/api/panel/apply/${task.id}/resume` },
    fields: {
      ...fields,
      ...(ready.why ? { why: ready.why } : {}),
      ...(ready.note ? { coverNote: ready.note } : {}),
    },
    answers: [...task.answers, ...saved.filter(({ question }) => !own.has(questionKey(question)))],
  };
}

/** One approved application for this browser, or null. Another browser never gets the same one. */
export async function leaseNext(
  userId: number,
  browserId: number,
  sites: string[],
  now = new Date(),
): Promise<NextTask | null> {
  const wanted = RUNNER_SITES.filter((site) => sites.includes(site)).map((site) => ({
    site,
    perDay: RUNNER[site].perDay,
  }));
  if (wanted.length === 0) return null;
  const waiting = async (tx: Sql) =>
    (await q.hasLiveLease(tx, userId)) ? [] : q.loadWaiting(tx, userId, wanted, dayStart(now));
  for (let round = 0; round < MOST_APPROVED_AT_ONCE; round += 1) {
    const [task] = await withQueue(userId, now, waiting);
    if (!task) return null;
    const payload = await payloadOf(userId, task);
    const until = new Date(now.getTime() + LEASE_MS);
    const isLeased = await withQueue(userId, now, async (tx) => {
      if (!(await waiting(tx)).some((one) => one.id === task.id)) return false;
      if (payload) await q.startLease(tx, userId, task.id, { by: browserId, until }, now);
      else await q.endLease(tx, userId, task.id, { state: 'stopped' }, now);
      return payload !== null;
    });
    if (isLeased && payload) return { ...payload, leaseUntil: until.toISOString() };
    // Taken by another browser in between: there is nothing more for this one now.
    if (payload) return null;
  }
  return null;
}

async function putOnTracker(userId: number, task: q.TaskRecord, now: Date): Promise<void> {
  const role = await getJobToApply(userId, task.roleId);
  if (!role || (await isDone(userId, task.roleId))) return;
  await markApplied(
    userId,
    { id: role.id, companyId: role.companyId },
    { on: indiaDate(now), site: siteName(task.site) },
    { now },
  );
}

const lost = () =>
  errors.conflict('This application is no longer with this browser. Do not send it.');

/** What a browser says about the application it has. Anybody else's is not found. */
export async function reportTask(
  userId: number,
  browserId: number,
  id: number,
  report: Report,
  now = new Date(),
): Promise<void> {
  /** Null: this was said before, or came too late to matter. */
  const check = async (tx: Sql): Promise<q.TaskRecord | null> => {
    const task = await ownTask(tx, userId, id);
    const isMine =
      task.leasedBy === browserId && (task.state === 'running' || task.state === 'submitting');
    if (report.state === 'applied') {
      if (task.state === 'applied') return null;
      // The site's own word counts, also when it comes after the lease ran out.
      if (isMine || task.state === 'unconfirmed') return task;
      throw lost();
    }
    if (isMine) return task.state === report.state ? null : task;
    if (task.state === report.state) return null;
    throw lost();
  };

  if (report.state === 'applied') {
    const task = await withQueue(userId, now, check);
    if (!task) return;
    await putOnTracker(userId, task, now);
  }
  await withQueue(userId, now, async (tx) => {
    const task = await check(tx);
    if (!task) return;
    if (report.state === 'submitting') {
      const until = new Date(now.getTime() + ANSWER_MS);
      return q.markSubmitting(tx, userId, id, until, now);
    }
    if (report.state === 'needs_you' && report.reason === 'blocked') {
      await q.turnSiteOff(tx, userId, task.site, 'blocked', now);
      getLogger().warn('apply.site_said_stop', { site: task.site });
    }
    // After the last press nobody can say that it did not go, unless the site says that it did.
    if (task.state === 'submitting' && report.state !== 'applied') {
      return q.endLease(tx, userId, id, { state: 'unconfirmed' }, now);
    }
    switch (report.state) {
      case 'needs_you': {
        const questions = report.reason === 'question' ? (report.questions ?? []) : [];
        const move = { state: report.state, reason: report.reason, questions };
        return q.endLease(tx, userId, id, move, now);
      }
      case 'applied':
        return q.endLease(tx, userId, id, { state: 'applied', proof: report.proof }, now);
      default:
        return q.endLease(tx, userId, id, { state: report.state }, now);
    }
  });
}

/** The approved resume, for the browser that has the application and only while it has it. */
export async function getTaskResume(
  userId: number,
  browserId: number,
  id: number,
  now = new Date(),
): Promise<MadeFile> {
  const task = await withQueue(userId, now, (tx) => ownTask(tx, userId, id));
  if (task.leasedBy !== browserId) throw errors.notFound('That application was not found.');
  const ready = await getReady(userId, task.roleId);
  const file =
    ready?.version === task.version ? await makeReadyFile(userId, task.roleId, 'pdf') : null;
  if (!file) throw errors.notFound('That application was not found.');
  return file;
}
