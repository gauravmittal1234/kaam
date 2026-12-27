import Link from 'next/link';
import { Card, Frame, Icon, PageHeader, type IconName } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { REGISTRATION_KEPT_DAYS } from '../constants';
import { DeleteAccountForm } from './DeleteAccountForm';
import { SignOutButton } from './SignOutButton';
import styles from './account.module.css';

const GOES: Record<AccountKind, string[]> = {
  candidate: [
    'Your profile, resumes, voice intro, preferences and pay figures.',
    'Your matches, pitches, tracker, interviews, offers and interview notes.',
    'Your applications on Rolish. The hiring teams lose their copy too, with their notes on you.',
    'Your LinkedIn connections list, your Gmail connection and any connected AI app.',
    'Your group posts and comments. A group you own passes to another member, or closes if there is none.',
    'Your name, words and hours as an insider. Anyone who booked a coming session with you gets a full refund.',
  ],
  hiring: [
    'Your name, your work email check and your sign-in.',
    'Your place on the company’s team. If nobody else on it is verified, its roles on Rolish close.',
  ],
};
const STAYS: Record<AccountKind, string[]> = {
  candidate: [
    'Emails sent from your own Gmail. They are in your mailbox and with the people who got them.',
    `Your email address and name, sealed for ${REGISTRATION_KEPT_DAYS} days because Indian law asks for it. After that they are erased too, once any money Rolish owes you is paid.`,
    `Group posts and comments of yours that somebody reported or a moderator removed, out of sight for ${REGISTRATION_KEPT_DAYS} days.`,
    'What you wrote in a report, until Rolish has decided it.',
    'Records of payments and sessions, without your name. For insiders, that includes the employer. If Rolish suspended you as an insider, it also keeps a scrambled form of your work email.',
  ],
  hiring: [
    'The company’s roles, and the messages and notes you wrote for it, without your name.',
    `Your email address and name, sealed for ${REGISTRATION_KEPT_DAYS} days because Indian law asks for it. After that they are erased too.`,
  ],
};

const SETTINGS: { href: string; title: string; text: string; icon: IconName }[] = [
  {
    href: '/preferences',
    title: 'Preferences',
    text: 'The jobs you want, your pay figures and your mailbox',
    icon: 'sliders',
  },
  {
    href: '/connect-ai',
    title: 'Connect your AI',
    text: 'Assistants that can use Rolish as you',
    icon: 'plug',
  },
];

/** The person's own account: who they are signed in as, and the way out. */
export function AccountView({
  email,
  kind,
  hasComingBooking = false,
}: {
  email: string;
  kind: AccountKind;
  /** They paid for an insider session that is still to come. */
  hasComingBooking?: boolean;
}) {
  return (
    <Frame kind="single">
      <PageHeader title="Your account" />
      <Card>
        <div className={styles.who}>
          <div>
            <p className={styles.small}>You sign in with</p>
            <p className={styles.address}>{email}</p>
          </div>
          <SignOutButton />
        </div>
        {kind === 'candidate' ? (
          <ul className={styles.settings}>
            {SETTINGS.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>
                  <Icon name={item.icon} />
                  <span>
                    <b>{item.title}</b>
                    <span className={styles.small}>{item.text}</span>
                  </span>
                  <Icon name="next" size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      <Card data-testid="delete-account">
        <details className={styles.delete}>
          <summary>
            <h2>Delete my account</h2>
            <span className={styles.small}>
              Read what is deleted and what stays, then confirm with a code.
            </span>
            <Icon name="down" size="sm" />
          </summary>
          <div className={styles.fates}>
            <section>
              <h3>
                <Icon name="trash" size="sm" />
                What is deleted
              </h3>
              <ul className={styles.points}>
                {GOES[kind].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
            <section>
              <h3>
                <Icon name="lock" size="sm" />
                What stays
              </h3>
              <ul className={styles.points}>
                {STAYS[kind].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          </div>
          <div className={styles.confirm}>
            {hasComingBooking ? (
              <p className={styles.notice} role="note">
                <Icon name="alert" size="sm" />
                <span>
                  You have booked an insider session. Deleting your account cancels it, with the
                  refund you would get by cancelling it yourself now. The session’s page shows the
                  amount.
                </span>
              </p>
            ) : null}
            <DeleteAccountForm email={email} />
          </div>
        </details>
      </Card>
    </Frame>
  );
}
