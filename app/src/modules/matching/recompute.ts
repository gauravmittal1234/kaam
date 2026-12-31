import { createHash } from 'node:crypto';
import { getDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { levelOf, roleFamilyOf } from '@/lib/title-kind';
import { namesOfWork } from '@/lib/title-words';
import { experienceYears } from '@/lib/work-years';
import { getCompany } from '@/modules/companies';
import type { DbOrTx } from '@/lib/db';
import { errors } from '@/lib/errors';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import {
  chooseRoleIds,
  knownPlace,
  listAddedRoles,
  listMatchableRoles,
  listSharedRolesById,
  namesAbroad,
  type MatchableRole,
  type RoleWishes,
} from '@/modules/roles';
import { explainTopMatches } from './explain';
import {
  loadLastScoring,
  loadSavedRoleIds,
  loadUnchanged,
  loadSummary,
  lockCandidateMatches,
  writeAddedMatch,
  writeMatches,
  type ComputedMatch,
  type LastScoring,
} from './queries';
import { scoringRules } from './rules';
import { coreTokens, scoreRole, type ScoreInput } from './score';
import { levelFor } from './years';

/**
 * Works out one candidate's matches against the open roles: every one while there are few, else
 * those that could fit. Run by a job when their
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

/** Everything is scored again after this long. */
const SCORED_FOR_MS = 7 * 24 * 60 * 60 * 1000;
/** A round of reading writes the time it began, and may take this long. */
const OVERLAP_MS = 20 * 60 * 1000;

/** Scores roles for one candidate. Null: their profile or preferences are not there yet. */
async function scorerFor(
  userId: number,
  now: Date,
): Promise<{
  score: (role: MatchableRole) => Promise<ComputedMatch>;
  by: string;
  /** They asked for a place abroad: jobs are read with theirs. */
  withPlacesAbroad: boolean;
} | null> {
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
  const by = createHash('sha256')
    .update(
      JSON.stringify([
        scoringRules(),
        ...[skills, years, profile.headline, preferences, minimumPayInr],
      ]),
    )
    .digest('hex');
  const score = async (role: MatchableRole): Promise<ComputedMatch> => {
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
  const withPlacesAbroad = preferences.locations.some((place) => knownPlace(place)?.abroad);
  return { score, by, withPlacesAbroad };
}

/** What jobs are chosen by, when there are too many to score them all. */
async function wishesOf(userId: number, now: Date): Promise<RoleWishes> {
  const [profile, preferences] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
  ]);
  const years = profile ? experienceYears(profile, now) : null;
  const { roleTitles, locations, isOpenToRemote } = preferences;
  const places = locations.flatMap((place) => knownPlace(place) ?? []);
  return {
    titles: roleTitles.map((title) => ({
      family: roleFamilyOf(title),
      words: coreTokens(title),
      names: namesOfWork(title),
    })),
    cities: places.flatMap(({ name, abroad }) => (abroad ? [] : [name])),
    abroad: await namesAbroad(places.flatMap(({ abroad }) => (abroad ? [abroad.as] : []))),
    isOpenToRemote,
    levels: [
      ...new Set([...roleTitles.map(levelOf), ...(years === null ? [] : [levelFor(years)])]),
    ],
    years,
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
  const scorer = await scorerFor(userId, now);
  if (!scorer)
    throw errors.validation('Confirm your profile and say what you are looking for first.');
  await writeAddedMatch(tx, userId, await scorer.score(role), now);
}

/**
 * How a job that nobody has saved would fit, by the same rules as one that is. Nothing is kept
 * and no AI is asked. Null without a confirmed profile and saved preferences.
 */
export async function scoreUnsaved(
  userId: number,
  role: MatchableRole,
): Promise<ComputedMatch | null> {
  const scorer = await scorerFor(userId, new Date());
  return scorer ? scorer.score(role) : null;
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
  const scorer = await scorerFor(userId, new Date());
  if (!scorer) return [];
  const roles = await listSharedRolesById(roleIds, scorer);
  return Promise.all(roles.map(scorer.score));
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
    const scorer = await scorerFor(userId, now);
    if (!scorer) return null;
    const { score, by, withPlacesAbroad } = scorer;
    const startedAt = new Date();
    /** Jobs whose stored score still stands. */
    let same: number[] = [];
    let scoring: LastScoring | null = null;

    const matches: ComputedMatch[] = [];
    // The jobs they added themselves come with every recompute, wherever the work is.
    for (const role of await listAddedRoles(userId)) matches.push(await score(role));
    const chosen = await chooseRoleIds(await wishesOf(userId, now), now);
    if (chosen) {
      const last = await loadLastScoring(userId);
      scoring = { by, at: startedAt, allAt: startedAt };
      if (last?.by === by && startedAt.getTime() - last.allAt.getTime() < SCORED_FOR_MS) {
        scoring.allAt = last.allAt;
        same = await loadUnchanged(userId, chosen, new Date(last.at.getTime() - OVERLAP_MS));
      }
      const isSame = new Set(same);
      const others = chosen.filter((id) => !isSame.has(id));
      for (let at = 0; at < others.length; at += PAGE) {
        for (const role of await listSharedRolesById(others.slice(at, at + PAGE), {
          withPlacesAbroad,
        }))
          matches.push(await score(role));
      }
    } else {
      for (let afterId = 0; ;) {
        const roles = await listMatchableRoles(afterId, PAGE);
        for (const role of roles) matches.push(await score(role));
        const last = roles.at(-1);
        if (roles.length < PAGE || !last) break;
        afterId = last.id;
      }
    }

    // A job they saved from the list of all jobs stays saved, wherever in the world it is.
    const considered = new Set([...same, ...matches.map((match) => match.roleId)]);
    const saved = (await loadSavedRoleIds(userId)).filter((id) => !considered.has(id));
    for (const role of await listSharedRolesById(saved, { withPlacesAbroad }))
      matches.push(await score(role));

    const isFirst = (await loadSummary(userId)) === null;
    await writeMatches(tx, userId, matches, now, same, scoring);
    return { considered: matches.length + same.length, isFirst };
  });
  if (!done) return { status: 'skipped', considered: 0, isFirst: false };
  getLogger().info('matching.recomputed', { userId, considered: done.considered });
  if (options.explain !== false) await explainMatchesForUser(userId, options);
  return { status: 'done', considered: done.considered, isFirst: done.isFirst };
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
