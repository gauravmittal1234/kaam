/**
 * Interview preparation: what is publicly known about a company, with sources, and one
 * candidate's own pack of questions, answers and practice for one interview.
 *
 * The company brief is shared by everybody preparing for that company and holds nothing about
 * them. A pack is only ever shown to its candidate. Nothing here sends anything to anyone.
 * Other modules import from here only.
 */
import { z } from 'zod';
import { recordAudit } from '@/lib/audit';
import { companyKey } from '@/lib/company-name';
import { getConfig } from '@/lib/config';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { enqueueIn } from '@/lib/jobs/queue';
import { readInput, typedText } from '@/lib/typed-text';
import { hasAiBudgetFor } from '@/modules/ai-spend';
import { getCompany } from '@/modules/companies';
import { listOwnInterviews } from '@/modules/interviews';
import { getMatchOrScore } from '@/modules/matching';
import { getPitchIdsForRoles, profileSourceText } from '@/modules/pitch';
import { takeOne } from '@/modules/plans';
import { getConfirmedProfile } from '@/modules/profile';
import { getRole } from '@/modules/roles';
import {
  countBriefsSince,
  countRunsSince,
  findPrepFor,
  insertBrief,
  insertPrep,
  insertRun,
  inTransaction,
  knownWebsite,
  listOwnPreps,
  loadBrief,
  loadOwnPrep,
  loadPrepCompanies,
  loadStartTimes,
  loadUsableBrief,
  lockKey,
  roleOfInterview,
  roleOfPitch,
  updatePrep,
  type PrepRow,
} from './queries';
import {
  BRIEF_FRESH_DAYS,
  PARTIAL_FRESH_DAYS,
  LIMITS,
  PREPS_PER_DAY,
  briefSchema,
  packSchema,
  sourcesSchema,
  type PrepListItem,
  type PrepSummary,
  type PrepView,
} from './types';

import { ownBriefText } from './write';

export { PREPS_PER_DAY, type PrepListItem, type PrepSummary, type PrepView } from './types';

/** Job kinds. The handlers are registered in ./jobs.ts. */
export const PREP_RESEARCH_JOB = 'prep.research';
export const PREP_WRITE_JOB = 'prep.write';

const NOT_FOUND = 'That preparation was not found.';
const DAY_MS = 24 * 60 * 60 * 1000;
/** Longer than both jobs may take together, with a queue before them: past this, it was lost. */
const LOST_AFTER_MS = 40 * 60 * 1000;
export const LOST_MESSAGE = 'This took too long and was stopped. Try again.';

/** Needs both the AI and web search. When either is off the screens say so. */
export function isPrepOn(): boolean {
  const { llm, webSearch } = getConfig().adapters;
  return llm !== 'off' && webSearch !== 'off';
}

// --- starting --------------------------------------------------------------------

/** "https://www.example.com/about" and "example.com" are both "example.com". */
export function domainOf(website: string): string | null {
  const typed = website.trim().toLowerCase();
  let host: string;
  try {
    host = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(typed) ? typed : `https://${typed}`).hostname;
  } catch {
    return null;
  }
  const bare = host.replace(/^www\./, '');
  return bare.length <= 253 && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/.test(bare)
    ? bare
    : null;
}

const oneLine = (limit: number, what: string, missing: string) =>
  typedText(limit, what)
    .transform((value) => value.replace(/\s+/g, ' '))
    .refine((value) => value !== '', missing);

const typedShape = {
  website: typedText(LIMITS.website, 'the website').default(''),
  jobText: typedText(LIMITS.jobText, 'the job description').default(''),
  aboutInterview: typedText(LIMITS.aboutInterview, 'what you know about the interview').default(''),
};
const idSchema = z.number().int().positive().max(2_147_483_647);
const inputSchema = z.union([
  z.strictObject({ roleId: idSchema }),
  z.strictObject({ interviewId: idSchema, ...typedShape }),
  z.strictObject({
    companyName: oneLine(LIMITS.companyName, 'the company name', 'Type the company’s name.'),
    roleTitle: oneLine(LIMITS.roleTitle, 'the job title', 'Type the job title.'),
    ...typedShape,
  }),
]);

interface Target {
  roleId: number | null;
  interviewId: number | null;
  companyName: string;
  websiteDomain: string | null;
  roleTitle: string;
  jobText: string;
  aboutInterview: string;
}

async function targetForRole(userId: number, roleId: number): Promise<Target> {
  // A role the candidate was matched to, or already has a pitch for.
  const isTheirs =
    (await getMatchOrScore(userId, roleId)) !== null ||
    (await getPitchIdsForRoles(userId, [roleId])).has(roleId);
  const role = isTheirs ? await getRole(roleId, userId) : null;
  if (!role) throw errors.notFound('That role is not in your matches.');
  const company = await getCompany(role.companyId);
  return {
    roleId: role.id,
    interviewId: null,
    companyName: role.companyName.slice(0, LIMITS.companyName),
    websiteDomain: company?.websiteDomain ?? null,
    roleTitle: role.title.slice(0, LIMITS.roleTitle),
    jobText: role.descriptionText.slice(0, LIMITS.jobText),
    aboutInterview: '',
  };
}

async function websiteOf(typed: string, companyName: string): Promise<string | null> {
  if (typed === '') return knownWebsite(companyName);
  const domain = domainOf(typed);
  if (!domain) throw errors.validation('Check the website. It should look like example.com.');
  return domain;
}

async function targetFor(userId: number, input: unknown): Promise<Target> {
  const typed = readInput(inputSchema, input);
  if ('roleId' in typed) return targetForRole(userId, typed.roleId);
  if ('companyName' in typed) {
    const { website, ...rest } = typed;
    return {
      roleId: null,
      interviewId: null,
      websiteDomain: await websiteOf(website, rest.companyName),
      ...rest,
    };
  }
  const interview = (await listOwnInterviews(userId)).find((own) => own.id === typed.interviewId);
  if (!interview || interview.status === 'cancelled') {
    throw errors.notFound('That interview was not found.');
  }
  const roleId = await roleOfInterview(userId, interview.id);
  const about = { aboutInterview: typed.aboutInterview };
  if (roleId !== null) return { ...(await targetForRole(userId, roleId)), ...about };
  return {
    ...about,
    roleId: null,
    interviewId: interview.id,
    companyName: interview.companyName,
    websiteDomain: await websiteOf(typed.website, interview.companyName),
    roleTitle: interview.roleTitle,
    jobText: typed.jobText,
  };
}

/** Within the transaction: counts this run, and finds or asks for the company's brief. */
async function claimBrief(
  tx: DbOrTx,
  userId: number,
  company: Pick<PrepRow, 'companyName' | 'websiteDomain'>,
  now: Date,
): Promise<{ briefId: number; isReady: boolean }> {
  if (!(await hasAiBudgetFor('prep.start'))) {
    throw errors.rateLimited(
      'Rolish has done as much preparation as it can today. Try again after midnight.',
    );
  }
  const since = new Date(now.getTime() - DAY_MS);
  if ((await countRunsSince(tx, userId, since)) >= PREPS_PER_DAY) {
    throw errors.rateLimited(
      `You have asked for ${PREPS_PER_DAY} preparations in the last 24 hours, which is the limit. Try again tomorrow.`,
    );
  }
  const name = companyKey(company.companyName) ?? company.companyName.toLowerCase();
  const key = `${name}|${company.websiteDomain ?? ''}`;
  await lockKey(tx, `prep-brief:${key}`);
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const fresh = await loadUsableBrief(tx, key, {
    whole: daysAgo(BRIEF_FRESH_DAYS),
    partial: daysAgo(PARTIAL_FRESH_DAYS),
  });
  if (fresh?.status === 'ready') return { briefId: fresh.id, isReady: true };
  if (fresh && now.getTime() - fresh.createdAt.getTime() < LOST_AFTER_MS) {
    return { briefId: fresh.id, isReady: false };
  }
  await lockKey(tx, 'prep-briefs');
  if ((await countBriefsSince(tx, since)) >= getConfig().prepResearchPerDay) {
    throw errors.rateLimited(
      'Rolish has looked up as many companies as it can today. Try again tomorrow.',
    );
  }
  const briefId = await insertBrief(tx, {
    companyKey: key,
    companyName: company.companyName,
    websiteDomain: company.websiteDomain,
    createdAt: now,
  });
  await enqueueIn(tx, PREP_RESEARCH_JOB, { briefId }, { maxAttempts: 2 });
  return { briefId, isReady: false };
}

/** An interview they have is always prepared for, however they came to it. */
async function isForInterview(userId: number, { roleId, interviewId }: Target): Promise<boolean> {
  if (interviewId !== null || roleId === null) return interviewId !== null;
  const pitchId = (await getPitchIdsForRoles(userId, [roleId])).get(roleId);
  const own = pitchId ? await listOwnInterviews(userId) : [];
  return own.some((one) => one.pitchId === pitchId && one.status !== 'cancelled');
}

/** Prepare for a role, an interview or a company typed in, or return the pack already there. */
export async function startPrep(
  userId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<{ prepId: number; created: boolean }> {
  const target = await targetFor(userId, input);
  if (!isPrepOn()) throw errors.conflict('Interview preparation is switched off right now.');
  if (!(await getConfirmedProfile(userId))) {
    throw errors.validation(
      'Confirm your profile first. Your questions and answers are written from it.',
    );
  }
  const isAlwaysFree = await isForInterview(userId, target);
  return inTransaction(async (tx) => {
    await lockKey(tx, `prep-runs:${userId}`);
    const existing =
      target.roleId !== null
        ? await findPrepFor(userId, { roleId: target.roleId }, tx)
        : target.interviewId !== null
          ? await findPrepFor(userId, { interviewId: target.interviewId }, tx)
          : null;
    if (existing) return { prepId: existing.id, created: false };
    const { briefId, isReady } = await claimBrief(tx, userId, target, now);
    const prepId = await insertPrep(tx, {
      ...target,
      userId,
      briefId,
      status: isReady ? 'writing' : 'researching',
      createdAt: now,
      updatedAt: now,
    });
    if (!isAlwaysFree) await takeOne(tx, { userId }, 'prep', `prep:${prepId}`, { now });
    await insertRun(tx, { userId, prepId, createdAt: now });
    if (isReady) await enqueueIn(tx, PREP_WRITE_JOB, { prepId, briefId }, { maxAttempts: 2 });
    await recordAudit(
      { actorUserId: userId, action: 'prep.started', subjectType: 'prep', subjectId: prepId },
      tx,
    );
    return { prepId, created: true };
  });
}

/**
 * The same preparation as a text for the candidate's own AI. No AI of ours is called, nothing is
 * looked up and nothing is kept, so it takes none of what a plan holds.
 */
export async function getOwnPrepBrief(
  userId: number,
  input: unknown,
  { now = new Date() }: { now?: Date } = {},
): Promise<string> {
  const target = await targetFor(userId, input);
  const profile = await getConfirmedProfile(userId);
  if (!profile) {
    throw errors.validation('Confirm your profile first. The brief is made from it.');
  }
  return ownBriefText({
    cv: profileSourceText(profile),
    job: target.jobText,
    companyName: target.companyName,
    roleTitle: target.roleTitle,
    aboutInterview: target.aboutInterview,
    now,
  });
}

const isLost = (prep: PrepRow, now: Date) =>
  (prep.status === 'researching' || prep.status === 'writing') &&
  now.getTime() - prep.updatedAt.getTime() > LOST_AFTER_MS;

const againSchema = z.strictObject({
  jobText: typedShape.jobText.optional(),
  aboutInterview: typedShape.aboutInterview.optional(),
});

/**
 * Write a pack again: after a failure, when the news has moved on, or with a job description
 * or notes on the interview added. The last pack stays on the page until the new one is ready.
 */
export async function refreshPrep(
  userId: number,
  prepId: number,
  input: unknown = {},
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  const typed = readInput(againSchema, input);
  if (!isPrepOn()) throw errors.conflict('Interview preparation is switched off right now.');
  if (!(await getConfirmedProfile(userId))) throw errors.validation('Confirm your profile first.');
  await inTransaction(async (tx) => {
    await lockKey(tx, `prep-runs:${userId}`);
    const prep = await loadOwnPrep(userId, prepId, tx);
    if (!prep) throw errors.notFound(NOT_FOUND);
    if ((prep.status === 'researching' || prep.status === 'writing') && !isLost(prep, now)) {
      throw errors.conflict('This is already being prepared.');
    }
    const { briefId, isReady } = await claimBrief(tx, userId, prep, now);
    await updatePrep(tx, prepId, {
      // A role's own description is kept: only one that was pasted can be changed.
      ...(typed.jobText !== undefined && prep.roleId === null ? { jobText: typed.jobText } : {}),
      ...(typed.aboutInterview !== undefined ? { aboutInterview: typed.aboutInterview } : {}),
      status: isReady ? 'writing' : 'researching',
      failure: null,
      briefId,
    });
    await insertRun(tx, { userId, prepId, createdAt: now });
    if (isReady) await enqueueIn(tx, PREP_WRITE_JOB, { prepId, briefId }, { maxAttempts: 2 });
  });
}

export async function deletePrep(userId: number, prepId: number): Promise<void> {
  await inTransaction(async (tx) => {
    const prep = await loadOwnPrep(userId, prepId, tx);
    if (!prep) throw errors.notFound(NOT_FOUND);
    // The screen says it is gone for good, so what was typed and written goes now.
    await updatePrep(tx, prepId, {
      deletedAt: new Date(),
      status: 'failed',
      jobText: '',
      aboutInterview: '',
      content: null,
      contentBriefId: null,
      writtenAt: null,
    });
    await recordAudit(
      { actorUserId: userId, action: 'prep.deleted', subjectType: 'prep', subjectId: prepId },
      tx,
    );
  });
}

// --- reading ---------------------------------------------------------------------

function summaryOf(prep: PrepRow, startsAt: Date | null, now: Date): PrepSummary {
  return {
    id: prep.id,
    companyName: prep.companyName,
    roleTitle: prep.roleTitle,
    status: isLost(prep, now) ? 'failed' : prep.status,
    startsAt,
    writtenAt: prep.writtenAt,
  };
}

export async function listPreps(
  userId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<PrepListItem[]> {
  const preps = await listOwnPreps(userId);
  const [starts, companyOf] = await Promise.all([
    loadStartTimes(userId, preps, now),
    loadPrepCompanies(userId, preps),
  ]);
  return preps.map((prep) => ({
    ...summaryOf(prep, starts.get(prep.id) ?? null, now),
    companyId: companyOf.get(prep.id) ?? null,
  }));
}

export async function getPrep(
  userId: number,
  prepId: number,
  { now = new Date() }: { now?: Date } = {},
): Promise<PrepView | null> {
  const prep = await loadOwnPrep(userId, prepId);
  if (!prep) return null;
  const starts = await loadStartTimes(userId, [prep], now);
  const brief = prep.contentBriefId === null ? null : await loadBrief(prep.contentBriefId);
  const pack = packSchema.safeParse(prep.content);
  const company = briefSchema.safeParse(brief?.content);
  const sources = sourcesSchema.safeParse(brief?.sources);
  return {
    ...summaryOf(prep, starts.get(prep.id) ?? null, now),
    roleId: prep.roleId,
    companyId: (await loadPrepCompanies(userId, [prep])).get(prep.id) ?? null,
    failure: isLost(prep, now) ? LOST_MESSAGE : prep.failure,
    aboutInterview: prep.aboutInterview,
    hasJobText: prep.jobText !== '',
    ready:
      pack.success && company.success && sources.success && brief?.researchedAt
        ? {
            pack: pack.data,
            brief: company.data,
            sources: sources.data,
            researchedAt: brief.researchedAt,
          }
        : null,
  };
}

export async function getPrepStatus(
  userId: number,
  prepId: number,
): Promise<{ status: PrepSummary['status'] } | null> {
  const prep = await loadOwnPrep(userId, prepId);
  return prep ? { status: summaryOf(prep, null, new Date()).status } : null;
}

/** The pack for one of the candidate's interviews: its own, or the one for its role. */
export async function findPrepIdForInterview(
  userId: number,
  interviewId: number,
): Promise<number | null> {
  const roleId = await roleOfInterview(userId, interviewId);
  const target = roleId === null ? { interviewId } : { roleId };
  return (await findPrepFor(userId, target))?.id ?? null;
}

/** The pack for a role, if the candidate has one. */
export async function findPrepIdForRole(userId: number, roleId: number): Promise<number | null> {
  return (await findPrepFor(userId, { roleId }))?.id ?? null;
}

/** As many as can be asked at the end of an interview. */
const ASKS_AT_HAND = 6;

/** The questions a candidate prepared to ask, to have at hand while the interview goes on. */
export async function listAsksAtHand(
  userId: number,
  about: { interviewId: number } | { pitchId: number },
): Promise<string[]> {
  const prepId =
    'interviewId' in about
      ? await findPrepIdForInterview(userId, about.interviewId)
      : await roleOfPitch(userId, about.pitchId).then((roleId) =>
          roleId === null ? null : findPrepIdForRole(userId, roleId),
        );
  const prep = prepId === null ? null : await getPrep(userId, prepId);
  return prep?.ready?.pack.ask.slice(0, ASKS_AT_HAND).map((each) => each.question) ?? [];
}
