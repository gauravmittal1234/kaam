'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import type { User } from '@/lib/db/schema';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import {
  beginTour,
  closeTip,
  endTour,
  finishPath,
  goToStop,
  hidePath,
  showPath,
  showTipsAgain,
  skipTeam,
} from '@/modules/guide';
import { bestJobId } from '../(candidate)/fresh-matches';
import type { ActionResult } from './as-candidate';

/** What somebody says about the guide. The session decides whose it is, on either side. */
async function asPerson(work: (user: User) => Promise<void>): Promise<ActionResult> {
  try {
    await work(await requireUser());
    return { ok: true };
  } catch (error) {
    if (!isAppError(error) || error.code === 'internal') {
      getLogger().error('guide.save_failed', { err: error });
    }
    return { ok: false, error: toPublicError(error).message };
  }
}
const homes = () => {
  revalidatePath('/home');
  revalidatePath('/hiring');
};

/** The page is not drawn again: the tip has left it already. */
export async function closeTipAction(id: string): Promise<ActionResult> {
  return asPerson((user) => closeTip(user.id, id));
}
export async function finishPathAction(): Promise<ActionResult> {
  return asPerson((user) => finishPath(user.id));
}
export async function hidePathAction(): Promise<ActionResult> {
  return asPerson(async (user) => {
    await hidePath(user.id);
    homes();
  });
}
export async function showPathAction(): Promise<ActionResult> {
  return asPerson(async (user) => {
    await showPath(user.id);
    homes();
  });
}
export async function skipTeamAction(): Promise<ActionResult> {
  return asPerson(async (user) => {
    if (user.kind === 'hiring') await skipTeam(user.id);
    homes();
  });
}
export async function showTipsAgainAction(): Promise<ActionResult> {
  return asPerson(async (user) => {
    await showTipsAgain(user.id);
    revalidatePath('/', 'layout');
  });
}

/** The tour starts at once. Which job of theirs it shows is looked up meanwhile. */
export async function startTourAction(): Promise<ActionResult<{ jobId?: number | null }>> {
  let jobId: number | null = null;
  const result = await asPerson(async (user) => {
    await beginTour(user);
    if (user.kind === 'candidate') jobId = await bestJobId(user.id);
  });
  return result.ok ? { ok: true, jobId } : result;
}
/** The page is not drawn again for either of these: nothing on it changes. */
export async function tourStopAction(id: string): Promise<ActionResult> {
  return asPerson((user) => goToStop(user, id));
}
export async function endTourAction(at: string): Promise<ActionResult> {
  return asPerson((user) => endTour(user, at));
}
