'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { findJobsNamed } from '@/modules/job-search';
import { checkApplied } from '@/modules/outreach';
import { setApplied } from '@/modules/panel';
import { keepAppliedJob } from '@/modules/reach';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * "I applied there": the same record the side panel makes. It costs no pitch, sends nothing and
 * is seen by nobody else.
 */

const roleSchema = z.number().int().positive().max(2_147_483_647);
const dayAndSite = (input: unknown) => {
  const { on, site } = z.looseObject({}).catch({}).parse(input) as { on?: unknown; site?: unknown };
  return checkApplied({ on, site: site || null }, new Date());
};

async function apply(
  userId: number,
  roleId: number,
  { on, site }: ReturnType<typeof checkApplied>,
) {
  await setApplied(userId, { roleId, on, site: site ?? '' });
  revalidatePath('/', 'layout');
  return {};
}

/** For a job they can see on Rolish. */
export async function markAppliedAction(roleId: unknown, input: unknown): Promise<ActionResult> {
  return asCandidate('applied.mark_failed', async (user) => {
    const id = roleSchema.safeParse(roleId);
    if (!id.success) throw errors.notFound('That job was not found.');
    return apply(user.id, id.data, dayAndSite(input));
  });
}

/** For a job typed in: the company, the title and the link if there is one. */
export async function addApplicationAction(input: unknown): Promise<ActionResult> {
  return asCandidate('applied.add_failed', async (user) => {
    // Before the job is kept: a wrong day must not leave a job without its application.
    const when = dayAndSite(input);
    const { roleId } = await keepAppliedJob(user.id, input);
    return apply(user.id, roleId, when);
  });
}

const SHOWN = 3;

/** Open jobs on Rolish that may be the one they are typing. */
export async function findAppliedJobAction(
  typed: unknown,
): Promise<ActionResult<{ jobs: { roleId: number; title: string; company: string }[] }>> {
  return asCandidate('applied.find_failed', async () => {
    const words = z.string().max(320).safeParse(typed);
    const jobs = words.success ? await findJobsNamed(words.data, SHOWN) : [];
    return {
      jobs: jobs.map((job) => ({ roleId: job.id, title: job.title, company: job.companyName })),
    };
  });
}
