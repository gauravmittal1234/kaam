import { createHash } from 'node:crypto';
import { getDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { experienceYears } from '@/lib/work-years';
import { getCompany } from '@/modules/companies';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import {
  listAddedRoles,
  listMatchableRoles,
  listSharedRolesById,
  type MatchableRole,
} from '@/modules/roles';
import { explainTopMatches } from './explain';
import {
  loadSavedRoleIds,
  loadSummary,
  lockCandidateMatches,
  writeAddedMatch,
  writeMatches,
  type ComputedMatch,
} from './queries';
import { scoreRole, type ScoreInput } from './score';

/**
 * Works out one candidate's matches against every open role. Run by a job when their
 * profile, their preferences or the roles change; never while a page loads.
 *
 * The candidate's minimum pay is read here to compare with posted pay. It is used for
 * the comparison only: it is not stored with a match, logged, or sent to the AI. The score
 * without that comparison is stored beside the full one, for connected assistants.
 */

export interface RecomputeResult {
  status: 'done' | 'skipped';
  considered: number;
  /** The candidate had no matches worked out before this. */
  isFirst: boolean;
}

const PAGE = 500;

/** Scores roles for one candidate. Null: their profile or preferences are not there yet. */
async function scorerFor(
  userId: number,
  now: Date,
): Promise<((role: MatchableRole) => Promise<ComputedMatch>) | null> {
  const [profile, preferences] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
  ]);
  if (!profile || !preferences.isSaved) return null;
  const { minimumPayInr } = await getOwnPay(userId);
  const skills = profile.skills.map((skill) => skill.name);
  const years = experienceYears(profile, now);

  const companies = new Map<number, ScoreInput['company']>();
  const companyFacts = async (companyId: number) => {
    let facts = companies.get(companyId);
    if (!facts) {
      const company = await getCompany(companyId);
      facts = {
        industry: company?.facts.industry.value ?? null,
        fundingStage: company?.facts.fundingStage.value ?? null,
        sizeBand: company?.facts.sizeBand.value ?? null,
      };
      companies.set(companyId, facts);
    }
    return facts;
  };
  return async (role) => {
    const scored = scoreRole({
      profile: { skills, years },
      preferences,
      minimumPayInr,
      role,
      company: await companyFacts(role.companyId),
    });
    return {
      roleId: role.id,
      ...scored,
      // Not the skills: the ones that matter to this role are named in the reasons, so a
      // note survives a change of skills that the posting does not mention.
      aiKey: createHash('sha256')
        .update(JSON.stringify([role.contentHash, scored.reasons, profile.headline]))
        .digest('hex'),
    };
  };
}

/**
 * Match one job the candidate has just added, now, so that its page is there when they save it.
 * Takes the same lock as a recompute, and must run in the transaction that stored the job.
 */
export async function matchAddedRole(
  tx: DbOrTx,
  userId: number,
  role: MatchableRole,
  now: Date,
): Promise<void> {
  const score = await scorerFor(userId, now);
  if (!score)
    throw errors.validation('Confirm your profile and say what you are looking for first.');
  await writeAddedMatch(tx, userId, await score(role), now);
}

/**
 * How a job that nobody has saved would fit, by the same rules as one that is. Nothing is kept
 * and no AI is asked. Null without a confirmed profile and saved preferences.
 */
export async function scoreUnsaved(
  userId: number,
  role: MatchableRole,
): Promise<ComputedMatch | null> {
  const score = await scorerFor(userId, new Date());
  return score ? score(role) : null;
}

/**
 * Open jobs from anywhere in the list of all jobs, scored now by the same rules. Only jobs that
 * could fit are kept with a candidate; the others are worked out when somebody looks at one.
 * Empty without a confirmed profile and saved preferences.
 */
export async function scoreSharedRoles(
  userId: number,
  roleIds: number[],
): Promise<ComputedMatch[]> {
  if (roleIds.length === 0) return [];
  const score = await scorerFor(userId, new Date());
  if (!score) return [];
  return Promise.all((await listSharedRolesById(roleIds)).map(score));
}

export async function recomputeMatchesForUser(
  userId: number,
  /** `explain: false` leaves out the optional AI notes (the job plans them, sample data has none). */
  options: { now?: Date; signal?: AbortSignal; explain?: boolean } = {},
): Promise<RecomputeResult> {
  const now = options.now ?? new Date();
  // One recompute at a time for a candidate. What it scores from is read after the lock
  // is held, so of two that overlap, the one that writes last read the newer profile.
  const done = await getDb().transaction(async (tx) => {
    await lockCandidateMatches(tx, userId);
    const score = await scorerFor(userId, now);
    if (!score) return null;

    const matches: ComputedMatch[] = [];
    // The jobs they added themselves come with every recompute, wherever the work is.
    for (const role of await listAddedRoles(userId)) matches.push(await score(role));
    for (let afterId = 0; ;) {
      const roles = await listMatchableRoles(afterId, PAGE);
      for (const role of roles) matches.push(await score(role));
      const last = roles.at(-1);
      if (roles.length < PAGE || !last) break;
      afterId = last.id;
    }

    // A job they saved from the list of all jobs stays saved, wherever in the world it is.
    const considered = new Set(matches.map((match) => match.roleId));
    const saved = (await loadSavedRoleIds(userId)).filter((id) => !considered.has(id));
    for (const role of await listSharedRolesById(saved)) matches.push(await score(role));

    const isFirst = (await loadSummary(userId)) === null;
    await writeMatches(tx, userId, matches, now);
    return { considered: matches.length, isFirst };
  });
  if (!done) return { status: 'skipped', considered: 0, isFirst: false };
  getLogger().info('matching.recomputed', { userId, considered: done.considered });
  if (options.explain !== false) await explainMatchesForUser(userId, options);
  return { status: 'done', ...done };
}

/** The optional AI notes on the matches as they stand. Never throws: they are an extra. */
export async function explainMatchesForUser(
  userId: number,
  options: { now?: Date; signal?: AbortSignal } = {},
): Promise<void> {
  try {
    await explainTopMatches(userId, { now: options.now ?? new Date(), signal: options.signal });
  } catch (error) {
    getLogger().warn('matching.explain_failed', { userId, err: error });
  }
}
