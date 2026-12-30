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
import * as p from './profile-queries';
import {
  describeJobFile,
  describeTrial,
  describeUsual,
  isLookedAt,
  isStillNeeded,
  makeJobFile,
  makeRestoreFile,
  putResumeChoice,
  resumeChoiceSchema,
  uploadName,
} from './profile-resume';
import {
  LEASE_MS,
  RUNNER_SITES,
  type FormQuestion,
  type Need,
  type NextTask,
  type Report,
  type RestoreReport,
  type RestoreTask,
  type RunnerList,
  type RunnerSite,
  type TaskState,
} from './runner-contract';
import {
  CHOICE_GROUPS,
  CHOICES,
  groupOf,
  isRunnerSite,
  nameOf,
  perDayOn,
  placeName,
  pressesOn,
  type ChoiceGroup,
} from './runner-sites';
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

/** The first form on a portal is sent by the person. A company's own form puts no account at risk. */
const mayPress = (site: RunnerSite, choices: q.SiteChoice[]) =>
  pressesOn(site) === 'rolish' ||
  (pressesOn(site) === 'after_first' &&
    choices.some((one) => one.site === site && one.firstSentAt !== null));
/** What can still be asked once the site has the first press. Anything else leaves it unknown. */
const ASKED_AFTER: readonly Need[] = [
  'question',
  'sign_in',
  'captcha',
  'code',
  'other_site',
  'blocked',
];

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
  /** One has gone through there, so Rolish presses send from now on. */
  mayPress: boolean;
  /** A browser of theirs has said that Chrome lets it open the site. */
  isInChrome: boolean;
  sentToday: number;
  perDay: number;
}

export async function listChoices(userId: number, now = new Date()): Promise<SendingChoice[]> {
  const [choices, sent] = await Promise.all([
    q.loadChoices(sqlPool(), userId),
    q.countSubmitted(userId, dayStart(now)),
  ]);
  return CHOICE_GROUPS.map((group) => {
    const { sites } = CHOICES[group];
    const mine = choices.filter(({ site }) => sites.includes(site));
    return {
      group,
      isOn: mine.length > 0 && mine.some(({ offReason }) => offReason === null),
      chosenAt: mine[0]?.chosenAt ?? null,
      isBlocked: mine.some(({ offReason }) => offReason === 'blocked'),
      mayPress: mayPress(sites[0]!, choices),
      isInChrome: mine.some(({ browserAt }) => browserAt !== null),
      sentToday: sites.reduce((sum, site) => sum + (sent.get(site) ?? 0), 0),
      perDay: perDayOn(sites[0]!),
    };
  });
}

const groupSchema = z.enum(CHOICE_GROUPS as [ChoiceGroup, ...ChoiceGroup[]], 'Choose the site.');
const choiceSchema = z.object({
  group: groupSchema,
  version: z.string().max(20),
  /** Asked for with Naukri only, and then always. */
  resume: resumeChoiceSchema.optional(),
});

/** "Apply for me here", with the day and the words they read. */
export async function allowSite(
  userId: number,
  input: unknown,
  now = new Date(),
): Promise<{ group: ChoiceGroup }> {
  const { group, version, resume } = readInput(choiceSchema, input);
  const choice = CHOICES[group];
  if (version !== choice.version) {
    throw errors.conflict('This text has changed. Load the page again and read it once more.');
  }
  if (group === 'naukri' && !resume) {
    throw errors.validation('Choose what happens to your Naukri resume.');
  }
  await withQueue(userId, now, async (tx) => {
    if (group === 'naukri' && resume) await putResumeChoice(tx, userId, resume, now);
    for (const site of choice.sites) await q.putChoice(tx, userId, site, choice.version, now);
  });
  return { group };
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
      if (known?.state === 'needs_you' && known.resumed) {
        throw errors.conflict('The site has part of this one already. Finish it first.');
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
      // Pressed once already: whether it went is for the person to say, not for us to forget.
      await q.endLease(tx, userId, id, { state: task.resumed ? 'unconfirmed' : 'stopped' }, now);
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
    throw errors.conflict(`Rolish is off for ${nameOf(site)}. Turn it on first.`);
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
  await settleTask(userId, task.roleId, hasGone ? 'applied' : 'stopped', null, now);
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
  /** Chrome lets the panel open that site. */
  isInChrome: boolean;
  /** Who says that it went. */
  confirmedBy: q.ConfirmedBy | null;
  /** The site whose form it was. */
  sentOn: RunnerSite;
  /** Their profile gets the resume for this job right now. */
  isUpdatingResume: boolean;
  /** Another application there that is not over: this one waits for it. */
  waitsFor: { roleId: number; title: string } | null;
}

/** Everything in line, on its way, or waiting for the person, and what ended lately. */
export async function listTasks(userId: number, now = new Date()): Promise<TaskView[]> {
  await sweep(userId, now);
  const [tasks, saved, choices, profile] = await Promise.all([
    q.loadTasks(userId),
    q.loadSavedAnswers(sqlPool(), userId),
    q.loadChoices(sqlPool(), userId),
    p.loadProfileResume(sqlPool(), userId),
  ]);
  const holder = tasks.find(({ id }) => id === profile.taskId);
  const isHeld = profile.jobSince !== null && isStillNeeded(holder, now);
  const holding = isHeld && holder ? await getJobToApply(userId, holder.roleId) : null;
  const inChrome = new Set(choices.filter((one) => one.browserAt).map(({ site }) => site));
  const known = new Map(saved.map(({ question, answer }) => [questionKey(question), answer]));
  const since = now.getTime() - 14 * 24 * 3_600_000;
  const shown = tasks.filter(
    (task) => task.state !== 'stopped' && (!task.finishedAt || task.finishedAt.getTime() > since),
  );
  const views = await Promise.all(
    shown.slice(0, 60).map(async (task) => {
      const role = await getJobToApply(userId, task.roleId);
      if (!role) return null;
      const { id, roleId, site, state, reason, url, proof, confirmedBy } = task;
      const questions = task.questions.map((one) => ({
        ...one,
        known: known.get(questionKey(one.question)) ?? '',
      }));
      const named = { title: role.title, company: role.companyName };
      const isInChrome = inChrome.has(site);
      return {
        id,
        roleId,
        ...named,
        site,
        state,
        reason,
        questions,
        url,
        proof,
        isInChrome,
        confirmedBy,
        sentOn: task.appliedOn ?? site,
        isUpdatingResume:
          state === 'running' && profile.taskId === id && task.profileReadyAt === null,
        waitsFor:
          holding && state === 'approved' && site === 'naukri' && holder?.id !== id
            ? { roleId: holding.id, title: holding.title }
            : null,
      };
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
): Promise<Omit<NextTask, 'leaseUntil' | 'mayPress'> | null> {
  const profile = await p.loadProfileResume(sqlPool(), userId);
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
    resumed: task.resumed,
    profileResume:
      task.site === 'naukri' && profile.mode === 'update' && !task.resumed
        ? await profileFileOf(userId, task)
        : null,
    answers: [...task.answers, ...saved.filter(({ question }) => !own.has(questionKey(question)))],
  };
}

async function profileFileOf(userId: number, task: q.TaskRecord) {
  const file = await describeJobFile(userId, task.roleId);
  if (!file) throw errors.conflict('The resume for this job could not be made.');
  return { ...file, url: `${getConfig().appUrl}/api/panel/apply/${task.id}/profile-resume` };
}

const NAUKRI = { site: 'naukri', perDay: perDayOn('naukri') };

/** What may go now, first the one that goes first. On Naukri one resume serves one application. */
async function loadGoing(
  tx: Sql,
  userId: number,
  sites: { site: string; perDay: number }[],
  now: Date,
): Promise<q.TaskRecord[]> {
  const profile = await p.loadProfileResume(tx, userId);
  if (profile.leasedBy !== null || (await q.hasLiveLease(tx, userId))) return [];
  const waiting = await q.loadWaiting(tx, userId, sites, dayStart(now));
  if (profile.mode === 'update' && (await q.isHalfWay(tx, userId, 'naukri'))) {
    return waiting.filter(({ site, resumed }) => site !== 'naukri' || resumed);
  }
  if (profile.jobSince === null) return waiting;
  const holder = profile.taskId === null ? null : await q.loadTask(tx, userId, profile.taskId);
  const isHeld = isStillNeeded(holder, now);
  return waiting.filter(
    (task) =>
      task.site !== 'naukri' ||
      task.resumed ||
      task.id === holder?.id ||
      // Without the update option the next one would go out with the resume of the last job.
      (!isHeld && profile.mode === 'update'),
  );
}

/**
 * A job's resume is on their profile and no application on Naukri needs it or waits for its own.
 * Or they asked for one update alone, which goes before the line.
 */
async function isRestoreDue(tx: Sql, userId: number, now: Date): Promise<boolean> {
  const profile = await p.loadProfileResume(tx, userId);
  const isTrial = profile.trial === 'asked';
  if ((profile.jobSince === null && !isTrial) || profile.usualKind === null) return false;
  if (profile.failedReason !== null || profile.leasedBy !== null) return false;
  if (await q.hasLiveLease(tx, userId)) return false;
  const naukri = (await q.loadChoices(tx, userId)).find(({ site }) => site === 'naukri');
  if (naukri?.offReason === 'blocked' || (isTrial && (!naukri || naukri.offReason))) return false;
  if (isLookedAt(profile, now)) return false;
  const holder = profile.taskId === null ? null : await q.loadTask(tx, userId, profile.taskId);
  if (isStillNeeded(holder, now)) return false;
  // An older one whose form is open, or that Naukri has half of, sends what is on the profile too.
  if (await q.isHalfWay(tx, userId, 'naukri')) return false;
  if (isTrial) return true;
  return (await loadGoing(tx, userId, [NAUKRI], now)).length === 0;
}

/** Their usual resume for this browser to put back, or null. */
async function leaseRestoreFor(
  userId: number,
  browserId: number,
  now: Date,
): Promise<RestoreTask | null> {
  if (!(await withQueue(userId, now, (tx) => isRestoreDue(tx, userId, now)))) return null;
  const profile = await p.loadProfileResume(sqlPool(), userId);
  const purpose = profile.trial === 'asked' ? 'try' : 'usual';
  const file = await (purpose === 'try' ? describeTrial(userId) : describeUsual(userId, profile));
  if (!file) return null;
  const until = new Date(now.getTime() + LEASE_MS);
  const at = await withQueue(userId, now, async (tx) => {
    if (!(await isRestoreDue(tx, userId, now))) return null;
    const isTrial = (await p.loadProfileResume(tx, userId)).trial === 'asked';
    if (isTrial !== (purpose === 'try')) return null;
    await p.leaseRestore(tx, userId, { by: browserId, until, version: file.version }, now);
    return p.stampUpload(tx, userId, now);
  });
  const url = `${getConfig().appUrl}/api/panel/apply/restore/resume`;
  if (!at) return null;
  const resume = { ...file, name: uploadName(file.name, at), url };
  return { site: 'naukri', purpose, resume, leaseUntil: until.toISOString() };
}

export interface NextUp {
  task: NextTask | null;
  restore: RestoreTask | null;
}

/** One approved application for this browser, or their usual resume to put back, or nothing. */
export async function leaseNext(
  userId: number,
  browserId: number,
  sites: string[],
  now = new Date(),
): Promise<NextUp> {
  const wanted = [...new Set(sites)]
    .filter(isRunnerSite)
    .map((site) => ({ site, perDay: perDayOn(site) }));
  if (wanted.length === 0) return { task: null, restore: null };
  await withQueue(userId, now, (tx) =>
    q.markBrowserReady(
      tx,
      userId,
      wanted.map(({ site }) => site),
      now,
    ),
  );
  if (wanted.some(({ site }) => site === 'naukri')) {
    // Before the jobs of other sites: recruiters read the profile meanwhile.
    const restore = await leaseRestoreFor(userId, browserId, now);
    if (restore) return { task: null, restore };
  }
  return { task: await leaseTask(userId, browserId, wanted, now), restore: null };
}

/** Another browser never gets the same one. */
async function leaseTask(
  userId: number,
  browserId: number,
  wanted: { site: RunnerSite; perDay: number }[],
  now: Date,
): Promise<NextTask | null> {
  const going = (tx: Sql) => loadGoing(tx, userId, wanted, now);
  for (let round = 0; round < MOST_APPROVED_AT_ONCE; round += 1) {
    const [task] = await withQueue(userId, now, going);
    if (!task) return null;
    const payload = await payloadOf(userId, task);
    const until = new Date(now.getTime() + LEASE_MS);
    const leased = await withQueue(userId, now, async (tx) => {
      if (!(await going(tx)).some((one) => one.id === task.id)) return null;
      if (!payload) {
        const state = task.resumed ? 'unconfirmed' : 'stopped';
        await q.endLease(tx, userId, task.id, { state }, now);
        return null;
      }
      const file = payload.profileResume;
      const profileVersion = file?.version ?? null;
      await q.startLease(tx, userId, task.id, { by: browserId, until, profileVersion }, now);
      const press = mayPress(task.site, await q.loadChoices(tx, userId));
      if (!file) return { mayPress: press };
      const name = uploadName(file.name, await p.stampUpload(tx, userId, now));
      return { mayPress: press, profileResume: { ...file, name } };
    });
    if (leased && payload) return { ...payload, ...leased, leaseUntil: until.toISOString() };
    // Taken by another browser in between: there is nothing more for this one now.
    if (payload) return null;
  }
  return null;
}

/** What stands in line and what waits for the person, for the panel. */
export async function listForRunner(userId: number, now = new Date()): Promise<RunnerList> {
  const [tasks, choices, sent, all, profile] = await Promise.all([
    listTasks(userId, now),
    q.loadChoices(sqlPool(), userId),
    q.countSubmitted(userId, dayStart(now)),
    q.loadTasks(userId),
    p.loadProfileResume(sqlPool(), userId),
  ]);
  const restoreState = () => {
    if (profile.leasedBy !== null) return 'running';
    if (isLookedAt(profile, now)) return 'held';
    const holder = all.find(({ id }) => id === profile.taskId);
    if (isStillNeeded(holder, now)) return 'held';
    const naukri = choices.find(({ site }) => site === 'naukri');
    return profile.failedReason !== null || naukri?.offReason === 'blocked' ? 'failed' : 'due';
  };
  const waitsOn = (site: RunnerSite, reason: Need) =>
    all.some(
      (task) =>
        task.state === 'needs_you' &&
        task.reason === reason &&
        (task.appliedOn ?? task.site) === site,
    );
  const siteOf = (site: RunnerSite): RunnerList['sites'][number] => {
    const choice = choices.find((one) => one.site === site);
    const isOn = choice !== undefined && choice.offReason === null;
    const [perDay, usedToday] = [perDayOn(site), sent.get(site) ?? 0];
    const stopped = !isOn
      ? choice?.offReason === 'blocked'
        ? 'blocked'
        : 'off'
      : usedToday >= perDay
        ? 'limit'
        : waitsOn(site, 'sign_in')
          ? 'sign_in'
          : waitsOn(site, 'send')
            ? 'send'
            : null;
    const updatesResume = site === 'naukri' && profile.mode === 'update';
    const press = mayPress(site, choices);
    return { site, isOn, perDay, usedToday, mayPress: press, stopped, updatesResume };
  };
  const named = ({ id, site, title, company }: TaskView) => ({ id, site, title, company });
  return {
    waiting: tasks
      .filter(({ state }) => state === 'approved')
      .map(named)
      .slice(0, 50),
    needsYou: tasks
      .filter(({ state }) => state === 'needs_you')
      .map((task) => ({
        ...named(task),
        reason: task.reason ?? ('changed_page' as const),
        questions: task.questions.map(({ question, options }) => ({
          question,
          ...(options ? { options } : {}),
        })),
      }))
      .slice(0, 50),
    sites: RUNNER_SITES.map(siteOf),
    restore:
      profile.jobSince === null && profile.trial !== 'asked'
        ? null
        : {
            site: 'naukri',
            purpose: profile.trial === 'asked' ? 'try' : 'usual',
            state: restoreState(),
          },
  };
}

async function putOnTracker(userId: number, task: q.TaskRecord, now: Date): Promise<void> {
  const role = await getJobToApply(userId, task.roleId);
  if (!role || (await isDone(userId, task.roleId))) return;
  await markApplied(
    userId,
    { id: role.id, companyId: role.companyId },
    { on: indiaDate(now), site: placeName(task.appliedOn ?? task.site) },
    { now },
  );
}

const lost = () =>
  errors.conflict('This application is no longer with this browser. Do not send it.');

type ProfileReport = Extract<Report, { state: 'updating_resume' | 'resume_ready' }>;

/** File names as a page shows them: other signs between the words, or cut at the end. */
function isSameName(shown: string, name: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[\s_-]+/g, '-');
  const cut = /^(.{8,}?)(?:…|\.{3})$/u.exec(shown.trim());
  return cut ? plain(name).startsWith(plain(cut[1]!)) : plain(shown) === plain(name);
}
const shownText = (report: { fileName: string; shownDate: string }) =>
  `${report.fileName} · ${report.shownDate}`.slice(0, 320);

/** The resume for this one job goes on their Naukri profile, and is there. */
async function reportProfile(
  userId: number,
  browserId: number,
  id: number,
  report: ProfileReport,
  now: Date,
): Promise<void> {
  const known = await withQueue(userId, now, (tx) => ownTask(tx, userId, id));
  // The design of a resume can change while a browser is at it, and then this is another file.
  const file = await describeJobFile(userId, known.roleId);
  await withQueue(userId, now, async (tx) => {
    const task = await ownTask(tx, userId, id);
    const profile = await p.loadProfileResume(tx, userId);
    if (task.leasedBy !== browserId || task.state !== 'running') throw lost();
    if (task.profileVersion === null || task.resumed) {
      throw errors.conflict('This one goes without a new resume. Do not touch the profile.');
    }
    if (file?.version !== task.profileVersion) {
      throw errors.conflict('The resume has changed meanwhile. Do not press.');
    }
    if (report.state === 'updating_resume') {
      if (profile.mode !== 'update' || profile.leasedBy !== null) {
        throw errors.conflict('Do not touch the profile now.');
      }
      if (profile.jobSince !== null && profile.taskId !== null && profile.taskId !== id) {
        const holder = await q.loadTask(tx, userId, profile.taskId);
        if (isStillNeeded(holder, now)) {
          throw errors.conflict('Another application still needs the resume that is there.');
        }
      }
      await q.setProfileReady(tx, userId, id, null);
      return p.holdProfile(tx, userId, id, now);
    }
    if (profile.jobSince === null || profile.taskId !== id) {
      throw errors.conflict('Say first that the resume is being updated.');
    }
    const name = uploadName(file.name, profile.uploadAt);
    if (report.version !== task.profileVersion || !isSameName(report.fileName, name)) {
      throw errors.conflict('That is not the resume for this job. Do not press.');
    }
    await q.setProfileReady(tx, userId, id, { at: now, shown: shownText(report) });
  });
}

/** How it went with the one resume: put back, or tried. */
export async function reportRestore(
  userId: number,
  browserId: number,
  report: RestoreReport,
  now = new Date(),
): Promise<void> {
  await withQueue(userId, now, async (tx) => {
    const profile = await p.loadProfileResume(tx, userId);
    if (profile.leasedBy !== browserId) {
      // Said twice, or the person did it themself meanwhile.
      const isDone = profile.trial === 'there' || (profile.jobSince === null && profile.putBackAt);
      if (report.state === 'restored' && isDone) return;
      throw errors.conflict('This is no longer with this browser. Do not upload.');
    }
    if (report.state === 'restored') {
      const isTrial = profile.trial === 'asked';
      const file = await (isTrial ? describeTrial(userId) : describeUsual(userId, profile));
      if (
        report.version !== profile.restoreVersion ||
        !isSameName(report.fileName, uploadName(file?.name ?? '', profile.uploadAt))
      ) {
        throw errors.conflict('That is not the resume that was given.');
      }
      if (isTrial) return p.markTried(tx, userId, shownText(report), now);
      return p.markPutBack(tx, userId, shownText(report), now);
    }
    if (report.reason === 'blocked') {
      await q.turnSiteOff(tx, userId, 'naukri', 'blocked', now);
      getLogger().warn('apply.site_said_stop', { site: 'naukri' });
    }
    await p.setRestoreFailure(tx, userId, report.reason, now);
  });
}

/** For the browser that puts it back, and only while it does. */
export async function getRestoreFile(
  userId: number,
  browserId: number,
  now = new Date(),
): Promise<MadeFile> {
  const profile = await withQueue(userId, now, (tx) => p.loadProfileResume(tx, userId));
  const file = profile.leasedBy === browserId ? await makeRestoreFile(userId, profile) : null;
  if (!file || file.version !== profile.restoreVersion) {
    throw errors.notFound('That file was not found.');
  }
  return { ...file, name: uploadName(file.name, profile.uploadAt) };
}

/** What a browser says about the application it has. Anybody else's is not found. */
export async function reportTask(
  userId: number,
  browserId: number,
  id: number,
  report: Report,
  now = new Date(),
): Promise<void> {
  if (report.state === 'updating_resume' || report.state === 'resume_ready') {
    return reportProfile(userId, browserId, id, report, now);
  }
  /** Null: this was said before, or came too late to matter. */
  const check = async (tx: Sql): Promise<q.TaskRecord | null> => {
    const task = await ownTask(tx, userId, id);
    const isMine =
      task.leasedBy === browserId && (task.state === 'running' || task.state === 'submitting');
    if (report.state === 'applied' || report.state === 'sent_by_person') {
      if (task.state === 'applied') return null;
      // The site's own word counts, also after the lease, or when the person pressed send.
      if (isMine || task.state === 'unconfirmed' || task.state === 'needs_you') return task;
      throw lost();
    }
    if (isMine) return task.state === report.state ? null : task;
    if (task.state === report.state) return null;
    throw lost();
  };

  if (report.state === 'applied' || report.state === 'sent_by_person') {
    const task = await withQueue(userId, now, check);
    if (!task) return;
    const appliedOn = report.appliedOn ?? task.appliedOn;
    await putOnTracker(userId, { ...task, appliedOn }, now);
  }
  await withQueue(userId, now, async (tx) => {
    const task = await check(tx);
    if (!task) return;
    const needsResume =
      task.profileVersion !== null && task.profileReadyAt === null && !task.resumed;
    // The site whose form it is. A page that a portal led on to has its own rules and its own day.
    const on =
      ('appliedOn' in report ? report.appliedOn : undefined) ?? task.appliedOn ?? task.site;
    if (report.state === 'submitting') {
      const choices = await q.loadChoices(tx, userId);
      if (!mayPress(on, choices)) {
        throw errors.conflict('The person sends this one. Do not press.');
      }
      if (on !== task.site) {
        await assertOn(tx, userId, on);
        const used = (await q.countSubmitted(userId, dayStart(now))).get(on) ?? 0;
        if (!task.resumed && used >= perDayOn(on)) {
          throw errors.conflict(`That is all for ${nameOf(on)} today. Do not press.`);
        }
      }
    }
    // On Naukri the next press sends what is on the profile, whoever presses.
    const isBeforePress =
      report.state === 'submitting' || (report.state === 'needs_you' && report.reason === 'send');
    if (isBeforePress && needsResume && on === task.site) {
      throw errors.conflict('The resume for this job is not on the profile yet. Do not press.');
    }
    if (on !== task.site) await q.setAppliedOn(tx, userId, id, on);
    if (report.state === 'submitting') {
      const until = new Date(now.getTime() + ANSWER_MS);
      return q.markSubmitting(tx, userId, id, until, now);
    }
    if (report.state === 'needs_you' && report.reason === 'blocked') {
      await q.turnSiteOff(tx, userId, on, 'blocked', now);
      getLogger().warn('apply.site_said_stop', { site: on });
    }
    // Once pressed, it is unknown whether it went, unless the site says so or asks for more.
    // "Stopped" right after `submitting` is said only when nothing was pressed.
    const isKnown =
      report.state === 'applied' ||
      report.state === 'sent_by_person' ||
      (report.state === 'needs_you' && ASKED_AFTER.includes(report.reason)) ||
      (report.state === 'stopped' && !task.resumed);
    if ((task.state === 'submitting' || task.resumed) && !isKnown) {
      return q.endLease(tx, userId, id, { state: 'unconfirmed' }, now);
    }
    switch (report.state) {
      case 'needs_you': {
        const questions = report.reason === 'question' ? (report.questions ?? []) : [];
        const move = { state: report.state, reason: report.reason, questions };
        return q.endLease(tx, userId, id, move, now);
      }
      case 'applied':
        await q.markFirstSent(tx, userId, on, now);
        return q.endLease(
          tx,
          userId,
          id,
          { state: 'applied', proof: report.proof, confirmedBy: 'site' },
          now,
        );
      case 'sent_by_person':
        return q.endLease(tx, userId, id, { state: 'applied', confirmedBy: 'person' }, now);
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

/** The same resume as everybody may read it, for their profile. Only for the browser that has the lease. */
export async function getTaskProfileResume(
  userId: number,
  browserId: number,
  id: number,
  now = new Date(),
): Promise<MadeFile> {
  const { task, uploadAt } = await withQueue(userId, now, async (tx) => ({
    task: await ownTask(tx, userId, id),
    uploadAt: (await p.loadProfileResume(tx, userId)).uploadAt,
  }));
  const file =
    task.leasedBy === browserId && task.profileVersion !== null
      ? await makeJobFile(userId, task.roleId)
      : null;
  if (!file || file.version !== task.profileVersion) {
    throw errors.notFound('That application was not found.');
  }
  return { ...file, name: uploadName(file.name, uploadAt) };
}
