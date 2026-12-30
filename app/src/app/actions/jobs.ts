'use server';

import { revalidatePath } from 'next/cache';
import {
  changeSearch,
  countJobs,
  followCompany,
  lookedAtSearch,
  removeSearch,
  saveSearch,
  sawFollowed,
  setFollowEmail,
  suggestJobs,
  type Counts,
  type Suggestion,
} from '@/modules/job-search';
import { addOwnSkill } from '@/modules/market';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for All jobs and Companies. The session decides whose searches and follows are
 * touched. What was typed is never logged.
 */

/** Job titles, companies and skills that begin with what was typed. */
export async function suggestJobsAction(
  typed: unknown,
): Promise<ActionResult<{ found: Suggestion[] }>> {
  return asCandidate('jobs.suggest_failed', async () => ({ found: await suggestJobs(typed) }));
}

/** How many jobs these filters would show, and each further choice, before they are applied. */
export async function countJobsAction(
  query: unknown,
): Promise<ActionResult<{ total: number; counts: Counts }>> {
  return asCandidate('jobs.count_failed', (user) => countJobs(user.id, query));
}

export async function saveSearchAction(search: {
  name: unknown;
  query: unknown;
  email: unknown;
}): Promise<ActionResult<{ id: number }>> {
  return asCandidate('jobs.save_search_failed', async (user) => {
    const { name, query, email } = Object(search) as Record<string, unknown>;
    const saved = await saveSearch(user.id, { name, query, email });
    revalidatePath('/jobs');
    return saved;
  });
}

export async function changeSearchAction(
  id: unknown,
  change: { name?: unknown; query?: unknown; email?: unknown; isPaused?: unknown },
): Promise<ActionResult> {
  return asCandidate('jobs.change_search_failed', async (user) => {
    await changeSearch(user.id, id, Object(change) as typeof change);
    revalidatePath('/jobs');
    return {};
  });
}

export async function removeSearchAction(id: unknown): Promise<ActionResult> {
  return asCandidate('jobs.remove_search_failed', async (user) => {
    await removeSearch(user.id, id);
    revalidatePath('/jobs');
    return {};
  });
}

/** Nothing is read again: what was new stays marked while they look at it. */
export async function lookedAtSearchAction(id: unknown): Promise<ActionResult> {
  return asCandidate('jobs.looked_failed', async (user) => {
    await lookedAtSearch(user.id, id);
    return {};
  });
}

export async function followCompanyAction(
  companyId: unknown,
  isOn: unknown,
): Promise<ActionResult> {
  return asCandidate('jobs.follow_failed', async (user) => {
    await followCompany(user.id, companyId, isOn);
    revalidatePath('/companies');
    revalidatePath('/jobs');
    revalidatePath('/home');
    return {};
  });
}

/** They have the new jobs of a followed company in front of them. Null: of all of them. */
export async function sawFollowedAction(companyId: unknown): Promise<ActionResult> {
  return asCandidate('jobs.saw_followed_failed', async (user) => {
    await sawFollowed(user.id, companyId);
    return {};
  });
}

export async function setFollowEmailAction(every: unknown): Promise<ActionResult> {
  return asCandidate('jobs.follow_email_failed', async (user) => {
    await setFollowEmail(user.id, every);
    revalidatePath('/jobs');
    revalidatePath('/companies');
    return {};
  });
}

/** "I have this": one skill more in their own profile, and their matches worked out again. */
export async function addSkillAction(skill: unknown): Promise<ActionResult> {
  return asCandidate('market.add_skill_failed', async (user) => {
    await addOwnSkill(user.id, skill);
    revalidatePath('/', 'layout');
    return {};
  });
}
