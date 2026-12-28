'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  addJob,
  readJob,
  removeJob,
  searchCompanies,
  writeToCompany,
  type CompanyChoice,
  type JobRead,
} from '@/modules/reach';
import { asCandidate, type ActionResult } from './as-candidate';

/**
 * Server actions for a job the candidate found themselves and for a company that has posted
 * none. The session decides whose they are; what the browser sends is checked in the module.
 */

const idSchema = z.number().int().positive().max(2_147_483_647);

/** Read a link or a pasted post. Nothing is kept: the candidate checks it first. */
export async function readJobAction(input: unknown): Promise<ActionResult<{ read: JobRead }>> {
  return asCandidate('reach.read_job_failed', async (user) => ({
    read: await readJob(user.id, input),
  }));
}

export async function addJobAction(
  input: unknown,
): Promise<ActionResult<{ roleId: number; isNew: boolean }>> {
  return asCandidate('reach.add_job_failed', async (user) => {
    const result = await addJob(user.id, input);
    revalidatePath('/matches');
    return result;
  });
}

export async function removeJobAction(roleId: unknown): Promise<ActionResult> {
  return asCandidate('reach.remove_job_failed', async (user) => {
    const id = idSchema.safeParse(roleId);
    if (!id.success) throw errors.notFound('That job was not found.');
    await removeJob(user.id, id.data);
    revalidatePath('/matches');
    return {};
  });
}

export async function searchCompaniesAction(
  text: unknown,
): Promise<ActionResult<{ companies: CompanyChoice[] }>> {
  return asCandidate('reach.search_failed', async () => ({
    companies: await searchCompanies(typeof text === 'string' ? text : ''),
  }));
}

export async function writeToCompanyAction(
  input: unknown,
): Promise<ActionResult<{ pitchId: number; created: boolean }>> {
  return asCandidate('reach.write_failed', async (user) => {
    const result = await writeToCompany(user.id, input);
    revalidatePath('/pitches');
    return result;
  });
}
