'use client';

import { useActionState, useState } from 'react';
import { changeEmailAction, type ChangeEmailState } from '@/app/actions/account';
import { reach } from '@/components/forms';
import { Button, Dialog, Field, useToast } from '@/components/ui';
import { CodeField } from '@/modules/accounts/components';
import styles from './account.module.css';

const START: ChangeEmailState = { step: 'email', email: '' };

/** Another address to sign in with: type it, then the code that was sent to it. */
export function ChangeEmail({ email }: { email: string }) {
  const toast = useToast();
  const [isOpen, setOpen] = useState(false);
  // Kept here, so closing the dialog by mistake does not lose the code that was sent.
  const [state, action, pending] = useActionState(
    async (previous: ChangeEmailState, formData: FormData): Promise<ChangeEmailState> => {
      const result = await reach(() => changeEmailAction(previous, formData));
      if ('isUnreached' in result) return { ...previous, error: result.error };
      if (result.step !== 'done') return result;
      setOpen(false);
      toast(`You now sign in with ${result.email}.`);
      return START;
    },
    START,
  );
  const isCode = state.step === 'code';

  return (
    <>
      <Button aria-haspopup="dialog" aria-label="Change email" onClick={() => setOpen(true)}>
        Change
      </Button>
      <Dialog
        title={isCode ? 'Type the code' : 'Change your sign-in email'}
        isOpen={isOpen}
        isLocked={pending}
        onClose={() => setOpen(false)}
        actions={
          <Button type="submit" form="change-email" variant="primary" busy={pending}>
            {isCode ? 'Change my email' : 'Send me a code'}
          </Button>
        }
      >
        <div className={styles.code}>
          <form id="change-email" action={action} noValidate key={state.step}>
            <input type="hidden" name="intent" value={isCode ? 'change' : 'request'} />
            {isCode ? (
              <>
                <input type="hidden" name="email" value={state.email} />
                <CodeField
                  error={state.error}
                  hint={`The 8-digit code we sent to ${state.email}. This signs out every other browser. For 7 days your old address can take the account back.`}
                />
              </>
            ) : (
              <Field
                label="New email"
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={state.email}
                error={state.error}
                missing="Type the new address."
                hint={`We send it a code. Until you type that code, you sign in with ${email}.`}
                required
              />
            )}
          </form>
          {isCode ? (
            <form action={action} className={styles.again}>
              <input type="hidden" name="email" value={state.email} />
              {state.notice && !state.error ? <p role="status">{state.notice}</p> : null}
              <span className={styles.acts}>
                <Button type="submit" name="intent" value="restart" variant="ghost" size="sm">
                  Other address
                </Button>
                <Button
                  type="submit"
                  name="intent"
                  value="request"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                >
                  Send a new code
                </Button>
              </span>
            </form>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
