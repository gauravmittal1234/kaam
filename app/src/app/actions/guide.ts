'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import type { User } from '@/lib/db/schema';
import { isAppError, toPublicError } from '@/lib/errors';
import { getLogger } from '@/lib/logger';
import { closeTip, finishPath, hidePath, showPath, showTipsAgain, skipTeam } from '@/modules/guide';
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
