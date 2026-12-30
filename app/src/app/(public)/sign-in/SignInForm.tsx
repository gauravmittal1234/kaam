'use client';

import Link from 'next/link';
import { useActionState, useState, type ReactNode } from 'react';
import { signInAction, type SignInState } from '@/app/actions/auth';
import { reach } from '@/components/forms';
import { Button, Field, Icon, type IconName } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { CodeField } from '@/modules/accounts/components';
import styles from './SignIn.module.css';
import { useTyped } from './Typed';

const KINDS: {
  value: AccountKind;
  name: string;
  icon: IconName;
  /** What the page says once this side is chosen. */
  title: string;
  text: string;
}[] = [
  {
    value: 'candidate',
    name: 'Job hunting',
    icon: 'briefcase',
    title: 'Show them how you would do the job',
    text: 'Pick a job that fits. We write a case study for it from your own work, and you send it.',
  },
  {
    value: 'hiring',
    name: 'Hiring',
    icon: 'people',
    title: 'See how they would do the job',
    text: 'Post a role. Each person answers with a case study for your team, before the resume.',
  },
];

/** Where the code is waiting, for the two kinds of mail most people have. */
const INBOXES: [RegExp, string, string][] = [
  [/@(gmail|googlemail)\.com$/i, 'Open Gmail', 'https://mail.google.com/'],
  [/@(outlook|hotmail|live)\.[a-z.]+$/i, 'Open Outlook', 'https://outlook.live.com/mail/'],
];

/** Email, then the code sent to it. */
export function SignInForm({
  jobHeading,
  note,
  terms,
  showDevMailboxLink,
  returnTo,
  job,
  isForPlans = false,
  startAs = 'candidate',
  say,
  after,
}: {
  /** Beside a job, whose title is the title of the page. */
  jobHeading?: { title: string; text: string; /** No job stands beside it. */ isAlone?: boolean };
  /** Under the button: how signing in works here, or who may. */
  note?: ReactNode;
  /** What going on agrees to. */
  terms?: ReactNode;
  showDevMailboxLink: boolean;
  /** Set when signing in to connect an app, which is for candidates only. */
  returnTo?: string;
  /** The number of the job whose link they opened. They go on to it, as a candidate. */
  job?: number;
  /** They came from the price page, and go on to choosing a plan. */
  isForPlans?: boolean;
  /** The side chosen before anything is pressed. A link for hiring teams says `?as=hiring`. */
  startAs?: AccountKind;
  /** Instead of the words of a side, when something in particular brought them. */
  say?: Partial<Record<AccountKind, { title: string; text: string }>>;
  /** Under the form while the email is asked for: what joining this way tells somebody. */
  after?: ReactNode;
}) {
  const [state, action, pending] = useActionState(
    async (previous: SignInState, formData: FormData): Promise<SignInState> => {
      const result = await reach(() => signInAction(previous, formData));
      return 'isUnreached' in result ? { ...previous, error: result.error } : result;
    },
    { step: 'email', email: '', accountKind: startAs },
  );
  // An answer to what was sent says nothing about what is being typed now.
  const [changed, setChanged] = useState<SignInState | null>(null);
  const error = changed === state ? undefined : state.error;
  const onInput = () => setChanged(state);
  const { setEmail } = useTyped();
  /** Connecting an app and applying for a job are for candidates: there is nothing to choose. */
  const hasChoice = !returnTo && !job;
  const Title = jobHeading && !jobHeading.isAlone ? 'h2' : 'h1';

  if (state.step === 'email') {
    return (
      <div className={styles.whole}>
        {jobHeading ? (
          <div className={jobHeading.isAlone ? styles.say : styles.head}>
            <Title>{jobHeading.title}</Title>
            <p>{jobHeading.text}</p>
          </div>
        ) : null}
        <form action={action} onInput={onInput} className={styles.form} noValidate>
          <input type="hidden" name="intent" value="request" />
          {hasChoice ? (
            <div className={styles.top}>
              <fieldset className={styles.switch}>
                <legend className="visually-hidden">What brings you here?</legend>
                {KINDS.map((kind) => (
                  <label key={kind.value}>
                    <input
                      type="radio"
                      name="accountKind"
                      value={kind.value}
                      defaultChecked={state.accountKind === kind.value}
                    />
                    <Icon name={kind.icon} />
                    <span>{kind.name}</span>
                  </label>
                ))}
              </fieldset>
              <div className={styles.say}>
                <h1>
                  {KINDS.map((kind) => (
                    <span key={kind.value} data-for={kind.value}>
                      {say?.[kind.value]?.title ?? kind.title}
                    </span>
                  ))}
                </h1>
                {KINDS.map((kind) => (
                  <p key={kind.value} data-for={kind.value}>
                    {say?.[kind.value]?.text ?? kind.text}
                  </p>
                ))}
              </div>
            </div>
          ) : (
            <input type="hidden" name="accountKind" value="candidate" />
          )}
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="you@example.com"
            defaultValue={state.email}
            onChange={(event) => setEmail(event.currentTarget.value)}
            error={error}
            required
            // Beside a job, the job is read first. On a phone the form stands under it.
            autoFocus={!job}
          />
          <Button type="submit" variant="primary" block busy={pending}>
            Send code
          </Button>
          {note && (hasChoice || jobHeading?.isAlone) ? (
            <p className={styles.note}>{note}</p>
          ) : null}
          {terms}
        </form>
        {after}
      </div>
    );
  }

  const inbox = INBOXES.find(([address]) => address.test(state.email));
  return (
    <div className={styles.whole} data-step="code">
      <div className={styles.head}>
        {returnTo ? null : <Title>Check your email</Title>}
        <p>
          Enter the 8-digit code sent to <b>{state.email}</b>. It works only in this browser.
        </p>
      </div>
      <form action={action} onInput={onInput} className={styles.form} noValidate>
        <input type="hidden" name="intent" value="verify" />
        {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
        {job ? <input type="hidden" name="job" value={job} /> : null}
        {isForPlans ? <input type="hidden" name="next" value="plans" /> : null}
        <input type="hidden" name="email" value={state.email} />
        <input type="hidden" name="accountKind" value={state.accountKind} />
        <CodeField sendsItself error={error} />
        {state.notice && !error ? (
          <p className={styles.notice} role="status">
            {state.notice}
          </p>
        ) : null}
        <Button type="submit" variant="primary" block busy={pending}>
          Sign in
        </Button>
      </form>
      <div className={styles.links}>
        {inbox ? (
          <a href={inbox[2]} target="_blank" rel="noreferrer" className={styles.inbox}>
            {inbox[1]}
            <Icon name="external" size="sm" />
          </a>
        ) : null}
        <form action={action}>
          <input type="hidden" name="intent" value="request" />
          <input type="hidden" name="email" value={state.email} />
          <input type="hidden" name="accountKind" value={state.accountKind} />
          <Button type="submit" variant="ghost" size="sm" disabled={pending}>
            Send a new code
          </Button>
        </form>
        <form action={action}>
          <input type="hidden" name="intent" value="restart" />
          <input type="hidden" name="accountKind" value={state.accountKind} />
          <Button type="submit" variant="ghost" size="sm" disabled={pending}>
            Use a different email
          </Button>
        </form>
      </div>
      {showDevMailboxLink ? (
        <p className={styles.dev}>
          Development: no email is sent. Read the code in the{' '}
          <Link href="/dev/mailbox" target="_blank">
            dev mailbox
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}
