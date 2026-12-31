'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { FoundItem } from '@/components/shell/find-places';
import { errors } from '@/lib/errors';
import { indiaDate, writeDay } from '@/lib/india-time';
import { listOwnInterviews, type OwnInterview } from '@/modules/interviews';
import type { Counts } from '@/modules/job-search';
import { readOwnQuery } from '@/modules/job-search/own-filters';
import { findJobsByName, setMatchState, type MatchState } from '@/modules/matching';
import { listAppliedRoleIds, listTracker, stageName, type TrackerItem } from '@/modules/outreach';
import { getPitchIdsForRoles } from '@/modules/pitch';
import { ownListFor } from '../(candidate)/matches/own-list';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for the candidate's own matches. The session decides whose matches are
 * touched; the role id from the browser only picks one of them.
 */

const roleIdSchema = z.number().int().positive().max(2_147_483_647);

/** Save ('saved'), dismiss ('dismissed') or put back ('new') one of the caller's matches. */
export async function setMatchStateAction(
  roleId: unknown,
  state: unknown,
): Promise<ActionResult<{ previous: MatchState }>> {
  return asCandidate('matches.set_state_failed', async (user) => {
    const id = roleIdSchema.safeParse(roleId);
    if (!id.success) throw errors.notFound('That role is not in your matches.');
    const result = await setMatchState(user.id, id.data, state);
    revalidatePath('/matches');
    revalidatePath('/home');
    return result;
  });
}

/** How many matches these filters would show, and each further choice, before they are applied. */
export async function countMatchesAction(
  query: unknown,
): Promise<ActionResult<{ total: number; counts: Counts }>> {
  return asCandidate('matches.count_failed', async (user) => {
    const asked = z.string().max(16_000).safeParse(query);
    if (!asked.success) throw errors.validation('Check the filters, and try again.');
    const { ids, counts } = await ownListFor(user.id, readOwnQuery(asked.data));
    return { total: ids.length, counts };
  });
}

/** With fewer letters than this, almost everything has them. As for jobs. */
const OWN_FROM = 2;
const OWN_SHOWN = 4;

/**
 * The search in the bar: the caller's own applications with how far each has got, and then open
 * jobs, by title or company. What was typed is never logged.
 */
export async function findJobsAction(
  typed: unknown,
): Promise<ActionResult<{ found: FoundItem[] }>> {
  return asCandidate('matches.find_failed', async (user) => {
    const words = z.string().max(100).safeParse(typed);
    if (!words.success) throw errors.validation('Type a job or a company.');
    const parts = words.data.toLowerCase().split(/\s+/).filter(Boolean);
    const isNamed = (...names: string[]) =>
      parts.every((part) => names.join(' ').toLowerCase().includes(part));
    const [jobs, own, interviews] = await Promise.all([
      findJobsByName(user.id, words.data),
      words.data.trim().length < OWN_FROM ? null : listTracker(user.id),
      listOwnInterviews(user.id),
    ]);
    const mine = (own?.items ?? []).filter((item) => isNamed(item.roleTitle, item.companyName));
    const pitchIds = await getPitchIdsForRoles(
      user.id,
      jobs.map((job) => job.roleId),
    );
    const isMine = (roleId: number) => mine.some((item) => item.pitchId === pitchIds.get(roleId));
    const wanted = words.data.trim().toLowerCase();
    return {
      found: [
        ...mine.slice(0, OWN_SHOWN).map((item) => ({
          href: `/tracker/${item.pitchId}`,
          label: `${item.roleTitle} · ${item.companyName}`,
          hint: standingOf(item, interviews),
          icon: 'send' as const,
          isFirst: true,
        })),
        ...jobs
          .filter((job) => !isMine(job.roleId))
          .map((job) => ({
            href: `/matches/${job.roleId}`,
            label: job.title,
            hint: job.companyName,
            icon: 'briefcase' as const,
            isFirst: [job.title, job.companyName].some((name) => name.toLowerCase() === wanted),
          })),
      ],
    };
  });
}

/** "Your application, interview 8 Jan", or how far it has got. */
function standingOf(item: TrackerItem, interviews: OwnInterview[]): string {
  const next = interviews
    .filter((each) => each.pitchId === item.pitchId && each.status === 'booked' && !each.hasStarted)
    .flatMap((each) => (each.startsAt ? [each.startsAt.getTime()] : []))
    .sort((a, b) => a - b)[0];
  if (next !== undefined) {
    const [, day, month] = writeDay(indiaDate(new Date(next))).split(' ');
    return `Your application, interview ${day} ${month}`;
  }
  // Nothing has gone out yet: it is not an application.
  if (item.stage === 'drafted' || item.stage === 'approved') return 'Your pitch, not sent yet';
  return `Your application, ${stageName(item).toLowerCase()}`;
}
