'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { signInAction, type SignInState } from '@/app/actions/auth';
import { reach } from '@/components/forms';
import { Button, Field, Icon, type IconName } from '@/components/ui';
import type { AccountKind } from '@/lib/db/schema';
import { CodeField } from '@/modules/accounts/components';
import styles from './SignIn.module.css';

const KINDS: { value: AccountKind; name: string; text: string; icon: IconName }[] = [
  { value: 'candidate', name: 'Looking for work', text: 'Find jobs and pitch', icon: 'briefcase' },
  { value: 'hiring', name: 'Hiring', text: 'Post roles, meet people', icon: 'people' },
];

/** Email, then the code sent to it. */
export function SignInForm({
  heading,
  showDevMailboxLink,
  returnTo,
  job,
  startAs = 'candidate',
}: {
  /** The page's title, when the form carries it. It changes with the step. */
  heading?: { title: string; text: string; /** Under the title of a job. */ isSecond?: boolean };
  showDevMailboxLink: boolean;
  /** Set when signing in to connect an app, which is for candidates only. */
  returnTo?: string;
  /** The number of the job whose link they opened. They go on to it, as a candidate. */
  job?: number;
  /** The side chosen before anything is pressed. A link for hiring teams says `?as=hiring`. */
  startAs?: AccountKind;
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

  const Title = heading?.isSecond ? 'h2' : 'h1';

  if (state.step === 'email') {
    return (
      <div className={styles.whole}>
        {heading ? (
          <div className={styles.head}>
            <Title>{heading.title}</Title>
            <p>{heading.text}</p>
          </div>
        ) : null}
        <form action={action} onInput={onInput} className={styles.form} noValidate>
          <input type="hidden" name="intent" value="request" />
          <Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            defaultValue={state.email}
            error={error}
            required
            // Beside a job, the job is read first. On a phone the form stands under it.
            autoFocus={!job}
          />
          {returnTo || job ? (
            <input type="hidden" name="accountKind" value="candidate" />
          ) : (
            <fieldset className={styles.kinds}>
              <legend>First time here? Choose one</legend>
              <div className={styles.cards}>
                {KINDS.map((kind) => (
                  <label key={kind.value}>
                    <input
                      type="radio"
                      name="accountKind"
                      value={kind.value}
                      defaultChecked={state.accountKind === kind.value}
                    />
                    <Icon name={kind.icon} />
                    <span className={styles.kindName}>{kind.name}</span>
                    <span className={styles.kindText}>{kind.text}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Button type="submit" variant="primary" block busy={pending}>
            Send code
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className={styles.whole} data-step="code">
      <div className={styles.head}>
        {heading ? <Title>Check your email</Title> : null}
        <p>
          Enter the 8-digit code sent to <b>{state.email}</b>. It works only in this browser.
        </p>
      </div>
      <form action={action} onInput={onInput} className={styles.form} noValidate>
        <input type="hidden" name="intent" value="verify" />
        {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
        {job ? <input type="hidden" name="job" value={job} /> : null}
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
