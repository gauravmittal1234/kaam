'use client';

import { useActionState } from 'react';
import { deleteAccountAction, type DeleteAccountState } from '@/app/actions/account';
import { Button, Field } from '@/components/ui';
import styles from './account.module.css';

const START: DeleteAccountState = { step: 'start' };

/** Two steps: ask for the code, then type it. Nothing is deleted by the first press. */
export function DeleteAccountForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(deleteAccountAction, START);

  if (state.step === 'start') {
    return (
      <form action={action} className={styles.form}>
        <input type="hidden" name="intent" value="request" />
        <p className={styles.text}>
          <b>This cannot be undone.</b> To make sure it is you, we send a code to <b>{email}</b>.
          Nothing is deleted until you type it.
        </p>
        {state.error ? (
          <p role="alert" className={styles.error}>
            {state.error}
          </p>
        ) : null}
        <div className={styles.row}>
          <Button type="submit" busy={pending}>
            Send me a code
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className={styles.form}>
      <form action={action} className={styles.form} noValidate>
        <input type="hidden" name="intent" value="delete" />
        <Field
          label="Code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={9}
          className={styles.code}
          hint={`The 8-digit code we sent to ${email}.`}
          error={state.error}
          required
          autoFocus
        />
        {state.notice && !state.error ? (
          <p className={styles.small} role="status">
            {state.notice}
          </p>
        ) : null}
        <div className={styles.row}>
          <Button type="submit" variant="danger" busy={pending}>
            Delete my account for good
          </Button>
        </div>
      </form>
      <div className={styles.row}>
        <form action={action}>
          <input type="hidden" name="intent" value="cancel" />
          <Button type="submit" variant="ghost" size="sm" disabled={pending}>
            Keep my account
          </Button>
        </form>
        <form action={action}>
          <input type="hidden" name="intent" value="request" />
          <Button type="submit" variant="ghost" size="sm" disabled={pending}>
            Send a new code
          </Button>
        </form>
      </div>
    </div>
  );
}
