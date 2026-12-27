'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { asCandidate, type ActionResult } from '@/app/actions/as-candidate';
import { ENGAGEMENTS } from '@/lib/engagement';
import { requestMatchRecompute } from '@/modules/matching';
import { getOwnPay, getPreferences, savePreferences } from '@/modules/profile';
import { INDIA_CITIES } from '@/modules/roles';

const changeSchema = z.union([
  z.object({ city: z.string().refine((city) => INDIA_CITIES.includes(city)) }),
  z.object({ remote: z.literal(true) }),
  z.object({ engagement: z.enum(ENGAGEMENTS) }),
]);

/**
 * Adds one city, remote work or one kind of work to the caller's own preferences. The rest,
 * private pay included, is read and written back here and never goes to the browser.
 */
export async function widenAction(change: unknown): Promise<ActionResult> {
  return asCandidate('preferences.widen_failed', async (user) => {
    const wanted = changeSchema.parse(change);
    const { isSaved: _, ...now } = await getPreferences(user.id);
    const add = (list: string[], value: string) => (list.includes(value) ? list : [...list, value]);
    await savePreferences(user.id, {
      ...now,
      ...(await getOwnPay(user.id)),
      ...('city' in wanted ? { locations: add(now.locations, wanted.city) } : {}),
      ...('remote' in wanted ? { isOpenToRemote: true } : {}),
      ...('engagement' in wanted ? { engagements: add(now.engagements, wanted.engagement) } : {}),
    });
    await requestMatchRecompute(user.id);
    revalidatePath('/', 'layout');
    return {};
  });
}
