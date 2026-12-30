'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { asCandidate, type ActionResult } from '@/app/actions/as-candidate';
import { errors } from '@/lib/errors';
import { requestMatchRecompute } from '@/modules/matching';
import { getOwnPay, getPreferences, savePreferences } from '@/modules/profile';

const words = z.array(z.string().max(200)).max(50);
const wishSchema = z.union([
  z.strictObject({ roleTitles: words.min(1, 'Add at least one role you want.') }),
  z
    .strictObject({ locations: words, isOpenToRemote: z.boolean() })
    .refine(
      ({ locations, isOpenToRemote }) => isOpenToRemote || locations.length > 0,
      'Add a city, or choose remote.',
    ),
  z.strictObject({ minimumPayInr: z.number().int().positive().nullable() }),
]);

/**
 * Changes one of the caller's own preferences where they are read: the roles, the places, or the
 * least pay. The rest, private pay included, is read and written back here and never goes to the
 * browser; the checks are those of the preferences themselves.
 */
export async function changeWishAction(change: unknown): Promise<ActionResult> {
  return asCandidate('preferences.change_failed', async (user) => {
    const parsed = wishSchema.safeParse(change);
    if (!parsed.success) throw errors.validation('Check what you entered, and try again.');
    const { isSaved: _, ...now } = await getPreferences(user.id);
    await savePreferences(user.id, { ...now, ...(await getOwnPay(user.id)), ...parsed.data });
    await requestMatchRecompute(user.id);
    revalidatePath('/', 'layout');
    return {};
  });
}
