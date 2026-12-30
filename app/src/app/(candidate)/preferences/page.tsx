import type { Metadata } from 'next';
import { requirePageUser } from '@/lib/auth';
import { getCompanyLogos } from '@/modules/companies';
import { getMailbox, MAILBOX_NOTES, safeReturnPath } from '@/modules/mailbox';
import { MailboxCard } from '@/modules/mailbox/components';
import { getMatchReadiness, listMatches } from '@/modules/matching';
import { listAppliedRoleIds, mailState } from '@/modules/outreach';
import { formatDay } from '@/modules/outreach/format';
import { getPicksChoice } from '@/modules/picks';
import { MorningCard } from '@/modules/picks/components';
import { listEmailRules } from '@/modules/email-rules';
import { EmailRulesCard } from '@/modules/email-rules/components';
import {
  getConfirmedProfile,
  getOwnPay,
  getPreferences,
  type ConfirmedProfile,
} from '@/modules/profile';
import { Card, CardBody, SheetRow } from '@/components/ui';
import { getWriterChoice, isPitchDraftingOn, ownAiNote } from '@/modules/pitch';
import { WriterSetting } from '@/modules/pitch/components';
import { getAllowance } from '@/modules/plans';
import { PreferencesForm } from '@/modules/profile/components';

export const metadata: Metadata = { title: 'Preferences' };
export const dynamic = 'force-dynamic';

/** The titles they have held, the newest first, each once. Then their headline. */
function titlesOf(profile: ConfirmedProfile | null): string[] {
  const titles = [...(profile?.experience.map((job) => job.title) ?? []), profile?.headline]
    // A headline can be a whole sentence; only a title is worth asking for.
    .map((title) => title?.trim() ?? '')
    .filter((title) => title.length > 0 && title.length <= 40);
  const byName = new Map(titles.map((title) => [title.toLowerCase(), title]));
  return [...byName.values()].slice(0, 3);
}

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
  const [preferences, pay, profile, mail, mailbox, picks, rules, writer, allowance] =
    await Promise.all([
      getPreferences(user.id),
      getOwnPay(user.id),
      getConfirmedProfile(user.id),
      mailState(user.id),
      getMailbox(user.id),
      getPicksChoice(user.id),
      listEmailRules(user.id),
      getWriterChoice(user.id),
      getAllowance({ userId: user.id }, 'pitch'),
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
    <PreferencesForm
      initial={preferences}
      pay={pay}
      firstRun={firstRun}
      hasProfile={profile !== null}
      fromProfile={{
        roles: titlesOf(profile),
        hasJob: (profile?.experience.length ?? 0) > 0,
        city: profile?.location?.split(',')[0]?.trim() || null,
      }}
      fit={firstRun ? null : await countThatFit(user.id)}
      // Not a step of the first run: connecting is asked for when there is a pitch to send.
      mailbox={
        note !== null ? (
          mailboxCard
        ) : mail.state === 'off' && !mailbox ? null : (
          <SheetRow
            id="mailbox"
            icon="send"
            title="Gmail"
            value={
              mail.state === 'off'
                ? 'Off'
                : mail.state === 'not_connected'
                  ? 'Not connected'
                  : mail.state === 'needs_reconnect'
                    ? 'Reconnect'
                    : mail.address
            }
          >
            {mailboxCard}
          </SheetRow>
        )
      }
      // Someone who has just been to Google reads how that went first.
      isMailboxFirst={note !== null}
      writer={
        <SheetRow
          id="writer"
          icon="edit"
          title="Who writes"
          value={writer === 'own_ai' ? 'My own AI' : 'Rolish'}
        >
          <Card id="writer">
            <CardBody>
              <WriterSetting
                chosen={writer}
                rolishOff={isPitchDraftingOn() ? null : 'Switched off right now.'}
                ownNote={ownAiNote(allowance)}
              />
            </CardBody>
          </Card>
        </SheetRow>
      }
      emails={
        <>
          <SheetRow id="emails" icon="bell" title="Morning email" value={picks.isOn ? 'On' : 'Off'}>
            <MorningCard isOn={picks.isOn} startsOn={picks.startsOn} />
          </SheetRow>
          <SheetRow
            id="email-rules"
            icon="text"
            title="Email rules"
            value={rules.length > 0 ? String(rules.length) : 'None'}
          >
            <EmailRulesCard rules={rules} firstName={profile?.fullName.split(' ')[0] ?? null} />
          </SheetRow>
        </>
      }
    />
  );
}

const COMPANIES_SHOWN = 4;

/** The count the Jobs page shows, for what is saved. Null while it is not known. */
async function countThatFit(userId: number) {
  if ((await getMatchReadiness(userId)).status !== 'ready') return null;
  const { items, counts } = await listMatches(
    userId,
    {},
    { leaveOut: await listAppliedRoleIds(userId) },
  );
  const companies = new Map(items.map((item) => [item.companyId, item.companyName]));
  const shown = [...companies].slice(0, COMPANIES_SHOWN);
  const logos = await getCompanyLogos(shown.map(([id]) => id));
  return {
    count: counts.fits,
    companies: shown.map(([id, name]) => ({ name, logo: logos.get(id) ?? null })),
  };
}
