'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { signInAction, type SignInState } from '@/app/actions/auth';
import { Button, Field } from '@/components/ui';
import styles from './SignIn.module.css';

const initialState: SignInState = { step: 'email', email: '', accountKind: 'candidate' };

export function SignInForm({
  showDevMailboxLink,
  returnTo,
}: {
  showDevMailboxLink: boolean;
  /** Set when signing in to connect an app, which is for candidates only. */
  returnTo?: string;
}) {
  const [state, action, pending] = useActionState(signInAction, initialState);

  if (state.step === 'email') {
    return (
      <form action={action} className={styles.form} noValidate>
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
          error={state.error}
          required
          autoFocus
        />
        {returnTo ? (
          <input type="hidden" name="accountKind" value="candidate" />
        ) : (
          <fieldset className={styles.kinds}>
            <legend>If this is your first time, you are</legend>
            <div className={styles.seg}>
              <label>
                <input
                  type="radio"
                  name="accountKind"
                  value="candidate"
                  defaultChecked={state.accountKind === 'candidate'}
                />
                Looking for work
              </label>
              <label>
                <input
                  type="radio"
                  name="accountKind"
                  value="hiring"
                  defaultChecked={state.accountKind === 'hiring'}
                />
                Hiring
              </label>
            </div>
          </fieldset>
        )}
        <Button type="submit" variant="primary" block busy={pending}>
          Send code
        </Button>
      </form>
    );
  }

  return (
    <div className={styles.form}>
      <p className={styles.lead}>
        Enter the 8-digit code sent to <b>{state.email}</b>. It works only in this browser.
      </p>
      <form action={action} className={styles.form} noValidate>
        <input type="hidden" name="intent" value="verify" />
        {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
        <input type="hidden" name="email" value={state.email} />
        <input type="hidden" name="accountKind" value={state.accountKind} />
        <Field
          label="Code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={9}
          className={styles.codeField}
          error={state.error}
          required
          autoFocus
        />
        {state.notice && !state.error ? (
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
