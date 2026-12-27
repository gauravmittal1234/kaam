import type { Metadata } from 'next';
import { Frame } from '@/components/ui';
import { requirePageUser } from '@/lib/auth';
import { getMailbox, MAILBOX_NOTES, safeReturnPath } from '@/modules/mailbox';
import { MailboxCard } from '@/modules/mailbox/components';
import { mailState } from '@/modules/outreach';
import { formatDay } from '@/modules/outreach/format';
import { getConfirmedProfile, getOwnPay, getPreferences } from '@/modules/profile';
import { PreferencesForm } from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Preferences' };
export const dynamic = 'force-dynamic';

/**
 * What the candidate wants, and their own pay figures. This is the candidate's own
 * screen: the only place the pay figures are sent to a browser.
 */
export default async function PreferencesPage({
  searchParams,
}: {
  searchParams: Promise<{ gmail?: string | string[]; back?: string | string[] }>;
}) {
  const user = await requirePageUser('candidate');
  const { gmail, back } = await searchParams;
  const [preferences, pay, profile, mail, mailbox] = await Promise.all([
    getPreferences(user.id),
    getOwnPay(user.id),
    getConfirmedProfile(user.id),
    mailState(user.id),
    getMailbox(user.id),
  ]);
  const firstRun = !preferences.isSaved && profile !== null;
  const note = MAILBOX_NOTES.find((item) => item === gmail) ?? null;
  const mailboxCard = (
    <MailboxCard
      state={mail.state}
      address={mail.address}
      connectedOn={mailbox ? formatDay(mailbox.connectedAt) : null}
      note={note}
      back={safeReturnPath(back)}
    />
  );
  return (
    <Frame kind="single">
      {/* Someone who has just been to Google reads how that went first. */}
      {note ? mailboxCard : null}
      <PreferencesForm
        initial={preferences}
        pay={pay}
        firstRun={firstRun}
        hasProfile={profile !== null}
      />
      {/* Not a step of the first run: connecting is asked for when there is a pitch to send. */}
      {firstRun || note ? null : mailboxCard}
    </Frame>
  );
}
