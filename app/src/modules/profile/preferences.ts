import { recordAudit } from '@/lib/audit';
import { getDb } from '@/lib/db';
import { tidyPlaces } from '@/modules/roles/place';
import { errors } from '@/lib/errors';
import { setFormPay, setOwnPay } from './private-pay';
import { loadPreferences, updateNotice, writePreferences } from './queries';
import { firstIssue, formFactsSchema, preferencesInputSchema, type Preferences } from './types';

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

/**
 * The three facts that application forms ask everybody for. They stay where the rest of the app
 * reads them, so a person says each of them once. The least pay they accept is not touched.
 */
export async function saveFormFacts(userId: number, input: unknown): Promise<void> {
  const parsed = formFactsSchema.safeParse(input);
  if (!parsed.success) throw errors.validation(firstIssue(parsed.error));
  const { noticePeriodDays, ...pay } = parsed.data;
  await getDb().transaction(async (tx) => {
    if (!(await updateNotice(tx, userId, noticePeriodDays))) {
      throw errors.conflict('Say what you are looking for first, in Preferences.');
    }
    await setFormPay(userId, pay, tx);
  });
}
