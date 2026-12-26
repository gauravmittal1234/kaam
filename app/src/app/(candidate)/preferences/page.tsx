import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import { PreferencesForm } from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Preferences' };
export const dynamic = 'force-dynamic';

/**
 * What the candidate wants, and their own pay figures. This is the candidate's own
 * screen: the only place the pay figures are sent to a browser.
 */
export default async function PreferencesPage() {
  const user = await requirePageUser('candidate');
  const [preferences, pay, profile] = await Promise.all([
    getPreferences(user.id),
    getOwnPay(user.id),
    getConfirmedProfile(user.id),
  ]);
  return (
    <PreferencesForm
      initial={preferences}
      pay={pay}
      firstRun={!preferences.isSaved && profile !== null}
    />
  );
}
