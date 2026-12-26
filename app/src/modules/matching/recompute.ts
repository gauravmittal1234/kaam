import { createHash } from 'node:crypto';
import { getDb } from '@/lib/db';
import { getLogger } from '@/lib/logger';
import { getCompany } from '@/modules/companies';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import { listMatchableRoles } from '@/modules/roles';
import { explainTopMatches } from './explain';
import { writeMatches, type ComputedMatch } from './queries';
import { scoreRole, type ScoreInput } from './score';

/**
 * Works out one candidate's matches against every open role. Run by a job when their
 * profile, their preferences or the roles change; never while a page loads.
 *
 * The candidate's minimum pay is read here to compare with posted pay. It is used for
 * the comparison only: it is not stored with a match, logged, or sent to the AI.
 */

export interface RecomputeResult {
  status: 'done' | 'skipped';
  considered: number;
}

const PAGE = 500;

export async function recomputeMatchesForUser(
  userId: number,
  /** `explain: false` leaves out the optional AI notes (sample data, scripts). */
  options: { now?: Date; signal?: AbortSignal; explain?: boolean } = {},
): Promise<RecomputeResult> {
  const now = options.now ?? new Date();
  const [profile, preferences] = await Promise.all([
    getConfirmedProfile(userId),
    getPreferences(userId),
  ]);
  if (!profile || !preferences.isSaved) return { status: 'skipped', considered: 0 };
  const { minimumPayInr } = await getOwnPay(userId);
  const skills = profile.skills.map((skill) => skill.name);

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

  const matches: ComputedMatch[] = [];
  for (let afterId = 0; ;) {
    const roles = await listMatchableRoles(afterId, PAGE);
    for (const role of roles) {
      const scored = scoreRole({
        profile: { skills },
        preferences,
        minimumPayInr,
        role,
        company: await companyFacts(role.companyId),
      });
      matches.push({
        roleId: role.id,
        ...scored,
        aiKey: createHash('sha256')
          .update(JSON.stringify([role.contentHash, scored.reasons, skills, profile.headline]))
          .digest('hex'),
      });
    }
    const last = roles.at(-1);
    if (roles.length < PAGE || !last) break;
    afterId = last.id;
  }

  await getDb().transaction((tx) => writeMatches(tx, userId, matches, now));
  getLogger().info('matching.recomputed', { userId, considered: matches.length });

  if (options.explain === false) return { status: 'done', considered: matches.length };
  try {
    await explainTopMatches(
      userId,
      { headline: profile.headline, skills, roleTitles: preferences.roleTitles },
      { now, signal: options.signal },
    );
  } catch (error) {
    // The AI pass is an extra. Matches are already saved and complete without it.
    getLogger().warn('matching.explain_failed', { userId, err: error });
  }
  return { status: 'done', considered: matches.length };
}
