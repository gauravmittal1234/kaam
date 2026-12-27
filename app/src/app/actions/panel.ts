'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { errors } from '@/lib/errors';
import { createPanelCode, removePanelBrowser } from '@/modules/panel';
import { asCandidate, type ActionResult } from './as-candidate';

/** Server actions for the page that connects the side panel. The session says who is acting. */

/** Show a new code. It is returned once and kept nowhere in a readable form. */
export async function createPanelCodeAction(): Promise<
  ActionResult<{ code: string; expiresAt: string }>
> {
  return asCandidate('panel.code_failed', async (user) => {
    const { code, expiresAt } = await createPanelCode(user.id);
    return { code, expiresAt: expiresAt.toISOString() };
  });
}

export async function removePanelBrowserAction(browserId: unknown): Promise<ActionResult> {
  return asCandidate('panel.remove_browser_failed', async (user) => {
    const id = z.number().int().positive().max(2_147_483_647).safeParse(browserId);
    if (!id.success) throw errors.notFound('That browser is not connected.');
    await removePanelBrowser(user.id, id.data);
    revalidatePath('/network/side-panel');
    return {};
  });
}
