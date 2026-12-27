'use client';

import { useActionState, useId, useState, type ReactNode } from 'react';
import { isUnreached, reach } from '@/components/forms';
import { Button, Dialog, useToast, type ButtonVariant } from '@/components/ui';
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
  /**
   * For something that cannot be undone: the button opens a dialog with this question, what
   * will happen, and the button that does it.
   */
  confirm?: {
    open: string;
    title: string;
    text: ReactNode;
    /** It takes something away: the button that does it is red. */
    isDestructive?: boolean;
  };
  /** What it is about, for a screen reader: "report 104". */
  about: string;
  /** The choices the decision needs. */
  children?: ReactNode;
}

/** One staff decision. The server asks for the confirmation as well. */
export function DecisionForm({
  action,
  values,
  submit,
  variant = 'outline',
  confirm,
  about,
  children,
}: DecisionFormProps) {
  const id = useId();
  const toast = useToast();
  const [isAsking, setAsking] = useState(false);
  const [state, send, isBusy] = useActionState<StaffFormState, FormData>(
    async (previous, formData) => {
      const result = await reach(() => action(previous, formData));
      if (isUnreached(result)) return { error: result.error };
      if (result.ok) {
        // The row may leave the page with the answer, so it is said outside the row.
        toast(result.ok, { duration: 8000 });
        setAsking(false);
      }
      return result;
    },
    {},
  );
  const button = (
    <Button
      type="submit"
      form={id}
      size={confirm ? 'md' : 'sm'}
      variant={confirm ? (confirm.isDestructive ? 'danger' : 'primary') : variant}
      busy={isBusy}
    >
      {submit}
      <span className="visually-hidden"> {about}</span>
    </Button>
  );
  const form = (
    <form id={id} action={send} className={confirm ? styles.ask : styles.form}>
      {Object.entries(values).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {confirm ? <input type="hidden" name="confirmed" value="yes" /> : null}
      {confirm ? <p>{confirm.text}</p> : null}
      {children}
      {confirm ? null : button}
      {state.error ? (
        <p role="alert" className={styles.error}>
          {state.error}
        </p>
      ) : null}
    </form>
  );
  if (!confirm) return form;
  return (
    <>
      <Button size="sm" variant={variant} aria-haspopup="dialog" onClick={() => setAsking(true)}>
        {confirm.open}
        <span className="visually-hidden"> {about}</span>
      </Button>
      <Dialog
        isAlert
        size="small"
        title={confirm.title}
        isOpen={isAsking}
        isLocked={isBusy}
        onClose={() => setAsking(false)}
        actions={
          <>
            {button}
            {/* Without a choice to make first, the keyboard starts on the way back. */}
            <Button
              variant="quiet"
              data-autofocus={children ? undefined : true}
              disabled={isBusy}
              onClick={() => setAsking(false)}
            >
              Go back
            </Button>
          </>
        }
      >
        {form}
      </Dialog>
    </>
  );
}
