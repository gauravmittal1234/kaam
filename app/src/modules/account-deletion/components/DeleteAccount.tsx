'use client';

import { useActionState, useState } from 'react';
import { deleteAccountAction, type DeleteAccountState } from '@/app/actions/account';
import { reach } from '@/components/forms';
import { Button, Dialog, Icon, type IconName } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { CodeField } from '@/modules/accounts/components';
import { REGISTRATION_KEPT_DAYS } from '../constants';
import styles from './account.module.css';

const START: DeleteAccountState = { step: 'start' };

interface Part {
  icon: IconName;
  title: string;
  lines: string[];
}

const GOES: Record<AccountKind, Part[]> = {
  candidate: [
    {
      icon: 'user',
      title: 'Who you are',
      lines: [
        'Your profile, resumes, voice intro, preferences and pay figures.',
        'Your LinkedIn connections list, your Gmail connection and any connected AI app.',
      ],
    },
    {
      icon: 'briefcase',
      title: 'Your job hunt',
      lines: [
        'Your matches, pitches, tracker, interviews, offers and interview notes.',
        'Your applications on Rolish. The hiring teams lose their copy too, with their notes on you.',
      ],
    },
    {
      icon: 'people',
      title: 'Your part in Rolish',
      lines: [
        'Your group posts and comments. A group you own passes to another member, or closes if there is none.',
        'Your name, words and hours as an insider. Anyone who booked a coming session with you gets a full refund.',
      ],
    },
  ],
  hiring: [
    {
      icon: 'user',
      title: 'Who you are',
      lines: ['Your name, your work email check and your sign-in.'],
    },
    {
      icon: 'people',
      title: 'Your place on the team',
      lines: ['If nobody else on it is verified, the company’s roles on Rolish close.'],
    },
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

/** The same in a line each. The whole of it is one press away, before anything is asked for. */
const STAYS_SHORT: Record<AccountKind, string[]> = {
  candidate: [
    'Emails you sent from your own Gmail',
    `Your name and email, ${REGISTRATION_KEPT_DAYS} days by law`,
    'Payment records, and reported posts',
  ],
  hiring: [
    'The company’s roles, messages and notes',
    `Your name and email, ${REGISTRATION_KEPT_DAYS} days by law`,
  ],
};

/**
 * The way out, in a dialog: what goes and what stays, then the emailed code. Nothing is deleted
 * by the first press.
 */
export function DeleteAccount({
  email,
  kind,
  hasComingBooking,
  hasPass = false,
}: {
  email: string;
  kind: AccountKind;
  hasComingBooking: boolean;
  /** A pass they paid for is still running. */
  hasPass?: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  // Kept here, so closing the dialog by mistake does not lose the code that was sent.
  const [state, action, pending] = useActionState(
    async (previous: DeleteAccountState, formData: FormData): Promise<DeleteAccountState> => {
      const result = await reach(() => deleteAccountAction(previous, formData));
      return 'isUnreached' in result ? { ...previous, error: result.error } : result;
    },
    START,
  );
  const isCode = state.step === 'code';
  const close = () => setOpen(false);

  return (
    <>
      <Button
        className={styles.open}
        aria-haspopup="dialog"
        aria-label="Delete my account"
        onClick={() => setOpen(true)}
      >
        Delete
      </Button>
      <Dialog
        title={isCode ? 'One last check' : 'Delete your account?'}
        size={isCode ? 'medium' : 'wide'}
        isOpen={isOpen}
        isLocked={pending}
        onClose={close}
        actions={
          isCode ? (
            <>
              <Button type="submit" form="delete-with-code" variant="danger" busy={pending}>
                Delete my account for good
              </Button>
              <form action={action} onSubmit={close}>
                <input type="hidden" name="intent" value="cancel" />
                <Button type="submit" variant="quiet" disabled={pending}>
                  Keep my account
                </Button>
              </form>
            </>
          ) : (
            <form action={action} className={styles.ask}>
              <input type="hidden" name="intent" value="request" />
              <p>
                <b>This cannot be undone.</b> We send a code to <b>{email}</b>. Nothing is deleted
                until you type it.
              </p>
              <Button type="submit" variant="danger" busy={pending}>
                Send me a code
              </Button>
            </form>
          )
        }
      >
        {isCode ? (
          <div className={styles.code}>
            <form id="delete-with-code" action={action} noValidate>
              <input type="hidden" name="intent" value="delete" />
              <CodeField error={state.error} hint={`The 8-digit code we sent to ${email}.`} />
            </form>
            <form action={action} className={styles.again}>
              <input type="hidden" name="intent" value="request" />
              {state.notice && !state.error ? <p role="status">{state.notice}</p> : null}
              <Button type="submit" variant="ghost" size="sm" disabled={pending}>
                Send a new code
              </Button>
            </form>
          </div>
        ) : (
          <div className={styles.fates}>
            {hasPass ? (
              <p className={styles.notice} role="note">
                <Icon name="alert" size="sm" />
                <span>
                  Your pass ends with your account, and nothing is paid back by itself. If you want
                  a refund, ask for it on the receipt first.
                </span>
              </p>
            ) : null}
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
            {state.error ? (
              <p role="alert" className={styles.problem}>
                <Icon name="alert" size="sm" />
                <span>{state.error}</span>
              </p>
            ) : null}
            <section className={styles.goes}>
              <h3>What is deleted</h3>
              <ul>
                {GOES[kind].map((part) => (
                  <li key={part.title}>
                    <span className={styles.gone}>
                      <Icon name={part.icon} />
                    </span>
                    <div>
                      <h4>{part.title}</h4>
                      {part.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            <section className={styles.stays}>
              <h3>
                <Icon name="lock" size="sm" />
                What stays
              </h3>
              <ul>
                {STAYS_SHORT[kind].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <details>
                <summary>
                  See exactly what stays, and why
                  <Icon name="down" size="sm" />
                </summary>
                <ul>
                  {STAYS[kind].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </section>
          </div>
        )}
      </Dialog>
    </>
  );
}
