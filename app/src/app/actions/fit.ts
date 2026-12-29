'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import {
  deletePage,
  makePage,
  publishPage,
  readAgain,
  saveWork,
  takeDownPage,
} from '@/modules/fit';
import { asCandidate, type ActionResult } from './as-candidate';

/** Pages for one job. The session says whose it is; an id only picks one of theirs. */

const idSchema = z.number().int().positive().max(2_147_483_647);
function idOf(value: unknown): number {
  const id = idSchema.safeParse(value);
  if (!id.success) throw errors.notFound('That page was not found.');
  return id.data;
}
const changed = (pageId: number) => {
  revalidatePath('/job-pages');
  revalidatePath(`/job-pages/${pageId}`);
};

export const makeFitPageAction = async (
  roleId: unknown,
): Promise<ActionResult<{ pageId: number }>> =>
  asCandidate('fit.make_failed', async (user) => {
    const made = await makePage(user.id, idOf(roleId));
    revalidatePath('/job-pages');
    return made;
  });

export const saveFitPageAction = async (pageId: unknown, edit: unknown): Promise<ActionResult> =>
  asCandidate('fit.save_failed', async (user) => {
    await saveWork(user.id, idOf(pageId), edit);
    return {};
  });

export const readFitAgainAction = async (pageId: unknown): Promise<ActionResult> =>
  asCandidate('fit.read_failed', async (user) => {
    await readAgain(user.id, idOf(pageId));
    changed(idOf(pageId));
    return {};
  });

export const publishFitPageAction = async (
  pageId: unknown,
): Promise<ActionResult<{ url: string }>> =>
  asCandidate('fit.publish_failed', async (user) => {
    const done = await publishPage(user.id, idOf(pageId));
    changed(idOf(pageId));
    return done;
  });

export const takeDownFitPageAction = async (pageId: unknown): Promise<ActionResult> =>
  asCandidate('fit.take_down_failed', async (user) => {
    await takeDownPage(user.id, idOf(pageId));
    changed(idOf(pageId));
    return {};
  });

export const deleteFitPageAction = async (pageId: unknown): Promise<ActionResult> =>
  asCandidate('fit.delete_failed', async (user) => {
    await deletePage(user.id, idOf(pageId));
    revalidatePath('/job-pages');
    return {};
  });
