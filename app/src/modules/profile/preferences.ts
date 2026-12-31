import { recordAudit } from '@/lib/audit';
import { tidyPlaces } from '@/modules/roles/place';
import { errors } from '@/lib/errors';
import { setOwnPay } from './private-pay';
import { loadPreferences, writePreferences } from './queries';
import { firstIssue, preferencesInputSchema, type Preferences } from './types';

/** What the candidate is looking for. Pay is saved alongside but read separately. */

export async function getPreferences(userId: number): Promise<Preferences> {
  return loadPreferences(userId);
}

export async function savePreferences(userId: number, input: unknown): Promise<Preferences> {
  const parsed = preferencesInputSchema.safeParse(input);
  if (!parsed.success) throw errors.validation(firstIssue(parsed.error));
  const { minimumPayInr, currentPayInr, ...preferences } = parsed.data;
  await writePreferences(
    userId,
    { ...preferences, locations: tidyPlaces(preferences.locations) },
    (tx) => setOwnPay(userId, { minimumPayInr, currentPayInr }, tx),
  );
  // No figures in the audit trail: only that preferences changed.
  await recordAudit({
    actorUserId: userId,
    action: 'preferences.saved',
    subjectType: 'candidate_preferences',
  });
  return loadPreferences(userId);
}
