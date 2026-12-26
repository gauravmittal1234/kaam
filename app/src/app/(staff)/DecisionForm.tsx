'use client';

import { useActionState, type ReactNode } from 'react';
import { Button, useToast, type ButtonVariant } from '@/components/ui';
import type { StaffFormState } from './run';
import styles from './staff.module.css';

type Action = (previous: StaffFormState, formData: FormData) => Promise<StaffFormState>;

export interface DecisionFormProps {
  action: Action;
  /** Sent with the form: the record it is about. */
  values: Record<string, string | number>;
  /** The button that does it. */
  submit: string;
  variant?: ButtonVariant;
  /** For something that cannot be undone: a first press opens this text and the button. */
  confirm?: { open: string; text: ReactNode };
  /** What it is about, for a screen reader: "report 104". */
  about: string;
  children?: ReactNode;
}

/**
 * One staff decision. The confirm step is the browser's own disclosure: Enter or Space opens
 * it, Tab goes on to the choices and the button. The server asks for the confirmation too.
 */
export function DecisionForm({
  action,
  values,
  submit,
  variant = 'outline',
  confirm,
  about,
  children,
}: DecisionFormProps) {
  const toast = useToast();
  const [state, send, isBusy] = useActionState<StaffFormState, FormData>(
    async (previous, formData) => {
      const result = await action(previous, formData);
      // The row may leave the page with the answer, so it is said outside the row.
      if (result.ok) toast(result.ok, { duration: 8000 });
      return result;
    },
    {},
  );
  const form = (
    <form action={send} className={styles.form}>
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {confirm ? <input type="hidden" name="confirmed" value="yes" /> : null}
      {confirm ? <p className={styles.warn}>{confirm.text}</p> : null}
      {children}
      <Button type="submit" size="sm" variant={confirm ? 'primary' : variant} busy={isBusy}>
        {submit}
        <span className="visually-hidden"> {about}</span>
      </Button>
      {state.error ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
    </form>
  );
  if (!confirm) return form;
  return (
    <details className={styles.confirm}>
      <summary>
        {confirm.open}
        <span className="visually-hidden"> {about}</span>
      </summary>
      {form}
    </details>
  );
}
