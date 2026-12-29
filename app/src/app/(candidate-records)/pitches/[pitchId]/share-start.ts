import type { ShareStart } from '@/components/forms/ShareFacts';
import { getLastShared } from '@/modules/hiring';
import { getConfirmedProfile, getPreferences } from '@/modules/profile';

/**
 * Where "Also share" starts for this candidate. A tick is on only if they ticked it the last
 * time; the values are what their profile and preferences say now, else what they gave then.
 */
export async function shareStart(userId: number): Promise<ShareStart> {
  const [last, profile, preferences] = await Promise.all([
    getLastShared(userId),
    getConfirmedProfile(userId),
    getPreferences(userId),
  ]);
  return {
    isNoticeOn: last !== null && last.noticeDays !== null,
    noticeDays: preferences.noticePeriodDays ?? last?.noticeDays ?? null,
    isCityOn: last !== null && last.city !== null,
    city: (profile?.location ?? last?.city ?? '').slice(0, 80),
    isMoveOn: last?.isOpenToMove ?? false,
  };
}
